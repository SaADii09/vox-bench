//! `/ws/stream` upgrade handler plus the per-connection relay loop.
//!
//! One connection is driven by a single task that owns the [`WebSocket`]:
//! the *recv* path stamps and chaos-injects inbound frames, the *send* path
//! drains the session's outbound channel onto the wire.
//!
//! `axum::extract::ws::WebSocket` exposes no `split()` (that helper lives in
//! `futures-util`, which is deliberately outside Step 3's production and test
//! tree except for the integration client), so `tokio::select!` multiplexes
//! the two directions instead. tokio's `select!` releases every polled future
//! before it runs the winning branch's handler, so the recv precondition
//! (`socket.recv()`) and the send handlers (`socket.send(...)`) borrow the
//! same socket without fighting each other.

use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;

use axum::extract::ws::{CloseCode, CloseFrame, Message, WebSocket, WebSocketUpgrade};
use axum::extract::{Query, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use bytes::Bytes;
use tokio::sync::mpsc;
use tokio::time::{interval, MissedTickBehavior};

use crate::api::AppState;
use crate::audio::{AudioFrame, FrameMetadata, BYTES_PER_FRAME, METADATA_INTERVAL};
use crate::relay::voice_sink::{OfflineEcho, VoiceSink};
use crate::timestamp::{timestamp_ns, HopTimestamps};

/// Query parameter carrying the target session id.
pub const SESSION_QUERY_PARAM: &str = "session";

/// WebSocket close code for anything that is not one exact 20ms PCM frame
/// (RFC 6455 `1003` — "unsupported data").
const CLOSE_INVALID_FRAME: CloseCode = 1003;

/// Close code for every clean, server-initiated teardown (barge-in, session
/// delete, closed loopback channel).
const CLOSE_NORMAL: CloseCode = 1000;

/// How often a live connection re-checks that its session still exists.
///
/// `DELETE /v1/sessions/{id}` happens on another connection, so the relay has
/// to notice it; 25ms keeps the observed close latency far below one audio
/// frame budget without busy-waiting.
const SESSION_TEARDOWN_POLL: Duration = Duration::from_millis(25);

/// How long a server-initiated close waits for the peer's close reply.
///
/// The reply — and any frame the peer already queued — must leave the socket
/// before it is dropped. Closing a TCP socket with unread inbound data makes
/// the OS answer with an RST, which destroys the close frame the peer has not
/// read yet (`WSAECONNRESET` on Windows). A peer that never replies costs one
/// timeout, so the bound stays small.
const CLOSE_HANDSHAKE_TIMEOUT: Duration = Duration::from_millis(500);

/// Extracts the target session id from an upgrade query string.
///
/// An absent or empty `session` parameter yields `None`, which the handler
/// turns into a `404` before any upgrade is attempted.
fn session_id_from(params: &HashMap<String, String>) -> Option<String> {
    params
        .get(SESSION_QUERY_PARAM)
        .filter(|id| !id.is_empty())
        .cloned()
}

/// `GET /ws/stream?session=<id>` — upgrades a session's PCM stream.
///
/// A missing or unknown session id answers a plain `404` *before* any
/// upgrade, so a browser client can tell a typo apart from an expired
/// session instead of seeing a mid-handshake failure.
pub async fn ws_stream(
    State(state): State<AppState>,
    Query(params): Query<HashMap<String, String>>,
    ws: WebSocketUpgrade,
) -> Response {
    let Some(session_id) = session_id_from(&params) else {
        return StatusCode::NOT_FOUND.into_response();
    };

    let known = state.sessions.lock().await.contains_key(&session_id);
    if !known {
        return StatusCode::NOT_FOUND.into_response();
    }

    ws.on_upgrade(move |socket| async move {
        run_connection(socket, state, session_id).await;
    })
}

/// Runs one upgraded connection until either relay direction ends.
///
/// The session leaves the registry as soon as the connection does, so a
/// later `GET /v1/sessions/{id}` reports the session as closed.
async fn run_connection(socket: WebSocket, state: AppState, session_id: String) {
    let Some(session) = state.sessions.lock().await.get(&session_id).cloned() else {
        // Deleted between the pre-upgrade 404 check and the upgrade itself.
        return;
    };

    // Bind a fresh outbound channel to this connection: the registry's sender
    // now points at this socket and the loopback sink feeds it.
    let (outbound_tx, mut outbound_rx) = mpsc::unbounded_channel::<AudioFrame>();
    if let Some(live) = state.sessions.lock().await.get_mut(&session_id) {
        live.tx = outbound_tx.clone();
    }
    let sink: Arc<dyn VoiceSink> = Arc::new(OfflineEcho::new(outbound_tx));

    let mut socket = socket;
    let mut sequence: u64 = 0;
    let mut since_metadata: usize = 0;
    let mut teardown_poll = interval(SESSION_TEARDOWN_POLL);
    teardown_poll.set_missed_tick_behavior(MissedTickBehavior::Delay);

    loop {
        tokio::select! {
            // ---- send path: outbound frames onto the wire ----
            outbound = outbound_rx.recv() => match outbound {
                Some(frame) if frame.metadata.barge_in_stop_ns.is_some() => {
                    let hops = HopTimestamps {
                        ingest_ns: frame.ingest_ns,
                        // Safe: the guard above proved the option is set.
                        barge_in_stop_ns: frame.metadata.barge_in_stop_ns.unwrap_or_default(),
                        ..HopTimestamps::default()
                    };
                    let _ = send_hops(&mut socket, &hops).await;
                    close_and_drain(&mut socket, CLOSE_NORMAL, "barge-in").await;
                    break;
                }
                Some(frame) => {
                    if send_binary(&mut socket, &frame.payload).await.is_err() {
                        break;
                    }
                    since_metadata += 1;
                    if since_metadata >= METADATA_INTERVAL {
                        since_metadata = 0;
                        let hops = HopTimestamps {
                            ingest_ns: frame.ingest_ns,
                            ..HopTimestamps::default()
                        };
                        if send_hops(&mut socket, &hops).await.is_err() {
                            break;
                        }
                    }
                }
                None => {
                    // The loopback sink lost its channel: nothing can ever flow again.
                    close_and_drain(&mut socket, CLOSE_NORMAL, "session sink closed").await;
                    break;
                }
            },

            // ---- recv path: ingest + deterministic chaos injection ----
            inbound = socket.recv() => match inbound {
                None | Some(Err(_)) | Some(Ok(Message::Close(_))) => {
                    break;
                }
                Some(Ok(Message::Binary(payload))) if payload.len() == BYTES_PER_FRAME => {
                    sequence += 1;
                    let ingest_ns = timestamp_ns();
                    session.record_ingest(ingest_ns).await;

                    // Chaotic decisions are taken under the guard, but never
                    // held across the await below (the sleep and the sink).
                    enum Decision {
                        Drop,
                        Jitter(u64),
                        BargeIn,
                    }
                    let decision = {
                        let mut injector = session.chaos.lock().await;
                        if injector.check_barge_in() {
                            Decision::BargeIn
                        } else if injector.should_drop() {
                            Decision::Drop
                        } else {
                            Decision::Jitter(injector.jitter_delay_ms())
                        }
                    };

                    match decision {
                        // Dropped frame: the ingest hop stays recorded, the
                        // payload is simply never forwarded.
                        Decision::Drop => continue,
                        Decision::BargeIn => {
                            let stop_ns = timestamp_ns();
                            session.record_barge_in_stop(ingest_ns, stop_ns).await;
                            emit_barge_in(&sink, sequence, ingest_ns, stop_ns).await;
                            // The send path flushes the stop metadata and closes.
                            continue;
                        }
                        Decision::Jitter(jitter_ms) => {
                            if jitter_ms > 0 {
                                tokio::time::sleep(Duration::from_millis(jitter_ms)).await;
                            }
                            // Barge-in is checked before *and* after the sleep:
                            // a trigger that lands mid-jitter still stops the
                            // turn instead of playing one more frame.
                            if session.chaos.lock().await.check_barge_in() {
                                let stop_ns = timestamp_ns();
                                session.record_barge_in_stop(ingest_ns, stop_ns).await;
                                emit_barge_in(&sink, sequence, ingest_ns, stop_ns).await;
                                continue;
                            }
                            let frame =
                                AudioFrame::new(sequence, Bytes::from(payload), ingest_ns);
                            if sink.send(frame).await.is_err() {
                                break;
                            }
                        }
                    }
                }
                Some(Ok(_)) => {
                    // Anything but a 960-byte binary PCM frame violates the
                    // relay's wire contract.
                    close_and_drain(
                        &mut socket,
                        CLOSE_INVALID_FRAME,
                        "expected 960-byte binary PCM frames",
                    )
                    .await;
                    break;
                }
            },

            // ---- control path: the session was deleted elsewhere ----
            _ = teardown_poll.tick() => {
                if !state.sessions.lock().await.contains_key(&session_id) {
                    close_and_drain(&mut socket, CLOSE_NORMAL, "session deleted").await;
                    break;
                }
            }
        }
    }

    // Either direction ended: the session no longer has a live socket.
    state.sessions.lock().await.remove(&session_id);
}

/// Queues the barge-in stop marker that ends the stream.
///
/// The stop travels in-band as [`FrameMetadata::barge_in_stop_ns`] on an
/// empty outbound frame, so the send path (which owns the socket) can emit
/// the final metadata frame and close without a second channel.
async fn emit_barge_in(
    sink: &Arc<dyn VoiceSink>,
    sequence: u64,
    ingest_ns: u64,
    barge_in_stop_ns: u64,
) {
    let marker = AudioFrame {
        sequence,
        payload: Bytes::new(),
        ingest_ns,
        metadata: FrameMetadata {
            barge_in_stop_ns: Some(barge_in_stop_ns),
            ..FrameMetadata::default()
        },
    };
    if let Err(error) = sink.send(marker).await {
        // The loopback is gone: the connection is already unwritable, so
        // dropping the marker only means the close frame carries no stop
        // timestamp. The hop log still records it.
        tracing::debug!("barge-in marker could not be queued: {error}");
    }
}

/// Writes one binary PCM payload.
async fn send_binary(socket: &mut WebSocket, payload: &Bytes) -> Result<(), axum::Error> {
    socket.send(Message::Binary(payload.to_vec())).await
}

/// Writes one JSON `HopTimestamps` metadata frame.
async fn send_hops(socket: &mut WebSocket, hops: &HopTimestamps) -> Result<(), axum::Error> {
    // `HopTimestamps` is trivially serializable; a failure here would be a
    // programming error, but it is reported instead of panicking mid-stream.
    let json = serde_json::to_string(hops).map_err(axum::Error::new)?;
    socket.send(Message::Text(json)).await
}

/// Closes the socket with a code and reason, then finishes the close
/// handshake.
///
/// The peer's reply — and any frame it already queued — has to be read out of
/// the socket before it is dropped. Closing a TCP socket that still holds
/// unread inbound data makes the OS answer with an RST, which destroys the
/// frames the peer has not read yet (`WSAECONNRESET` on Windows); a peer that
/// never replies only costs [`CLOSE_HANDSHAKE_TIMEOUT`].
async fn close_and_drain(socket: &mut WebSocket, code: CloseCode, reason: &'static str) {
    let close = Message::Close(Some(CloseFrame {
        code,
        reason: reason.into(),
    }));
    if socket.send(close).await.is_err() {
        return;
    }

    let _ = tokio::time::timeout(CLOSE_HANDSHAKE_TIMEOUT, async {
        while let Some(Ok(message)) = socket.recv().await {
            if matches!(message, Message::Close(_)) {
                break;
            }
        }
    })
    .await;
}

#[cfg(test)]
mod tests {
    use super::*;

    fn params(pairs: &[(&str, &str)]) -> HashMap<String, String> {
        pairs
            .iter()
            .map(|(key, value)| ((*key).to_string(), (*value).to_string()))
            .collect()
    }

    #[test]
    fn session_id_from_reads_the_query_param() {
        let query = params(&[(SESSION_QUERY_PARAM, "0f1e-d2c3")]);
        assert_eq!(
            session_id_from(&query).as_deref(),
            Some("0f1e-d2c3"),
            "the session param selects the session"
        );
    }

    #[test]
    fn session_id_from_rejects_missing_and_empty_values() {
        let missing = params(&[("frame", "960")]);
        assert_eq!(session_id_from(&missing), None, "no session param");

        let empty = params(&[(SESSION_QUERY_PARAM, "")]);
        assert_eq!(session_id_from(&empty), None, "empty session param");
    }
}
