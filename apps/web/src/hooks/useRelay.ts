"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createSession,
  deleteSession,
  type SessionCreated,
} from "@/lib/api";
import { RelayClient } from "@/lib/relay-client";
import { renderSineFrame } from "@/lib/pcm";
import { BENCH_SESSION_CHAOS, type HopTimestamps, type RelayStatus } from "@/lib/types";

/** Probe tone streamed through the relay once a session is open (Hz). */
const PROBE_TONE_HZ = 440;
/** Frames in the upstream audit burst — three 20 ms frames. */
const BURST_FRAMES = 3;
/** One 20 ms frame period, matching the relay's audio cadence. */
const FRAME_PERIOD_MS = 20;

export interface RelaySession {
  /** Live relay socket status. */
  status: RelayStatus;
  /** Session id of the open (or last) stream; empty before the first one. */
  sessionId: string;
  /** Most recent decoded 20 ms PCM frame, or null before the first one. */
  lastSamples: Float32Array | null;
  /** Most recent fully stamped hop record, or null before the first turn. */
  hops: HopTimestamps | null;
  /** Number of fully stamped hop records received on this stream. */
  turnCount: number;
  /** Attach to an existing session, or open a fresh one when no id is given. */
  connect: (sessionId?: string) => Promise<string | null>;
  /** Close the relay socket and retire the session. */
  disconnect: () => void;
}

/** True when every hop the waterfall needs is stamped (a control frame is not). */
function isMeasuredTurn(hops: HopTimestamps): boolean {
  return (
    hops.ingest_ns > 0 &&
    hops.vad_end_ns > 0 &&
    hops.first_token_ns > 0 &&
    hops.first_audio_ns > 0
  );
}

/**
 * React binding for {@link RelayClient}: owns the session lifecycle
 * (open -> stream an audit burst -> receive echoed PCM + hop metadata -> close),
 * and keeps the relay's hop records in state for the TTFA waterfall.
 *
 * Nothing here fabricates a measurement: `hops`/`lastSamples` stay null until
 * a real record arrives from the relay.
 */
export function useRelay(): RelaySession {
  const client = useMemo(() => new RelayClient(), []);
  const [status, setStatus] = useState<RelayStatus>(client.status);
  const [sessionId, setSessionId] = useState("");
  const [lastSamples, setLastSamples] = useState<Float32Array | null>(null);
  const [hops, setHops] = useState<HopTimestamps | null>(null);
  const [turnCount, setTurnCount] = useState(0);
  const sessionRef = useRef("");

  useEffect(() => {
    const offFrame = client.onFrame((samples) => setLastSamples(samples));
    const offHops = client.onHops((record) => {
      if (!isMeasuredTurn(record)) return;
      setHops(record);
      setTurnCount((count) => count + 1);
    });
    const offStatus = client.onStatus((next) => setStatus(next));
    return () => {
      offFrame();
      offHops();
      offStatus();
      client.disconnect();
    };
  }, [client]);

  // Upstream audit burst: once the socket is open for a session, stream three
  // 20 ms probe frames. The relay echoes them through the mock pipeline with
  // their hop metadata, which is what the waterfall measures. Frames already
  // ingested when the socket closes are simply not echoed.
  useEffect(() => {
    if (status !== "open" || !sessionId) return;
    let cancelled = false;
    let sent = 0;
    const tick = (): void => {
      if (cancelled || sent >= BURST_FRAMES) return;
      client.sendPcmFrame(renderSineFrame(PROBE_TONE_HZ));
      sent += 1;
      window.setTimeout(tick, FRAME_PERIOD_MS);
    };
    tick();
    return () => {
      cancelled = true;
    };
  }, [status, sessionId, client]);

  const connect = useCallback(
    async (existingId?: string): Promise<string | null> => {
      let id = existingId?.trim() ? existingId.trim() : "";
      if (!id) {
        let created: SessionCreated | null = null;
        try {
          created = await createSession(BENCH_SESSION_CHAOS);
        } catch {
          created = null;
        }
        if (!created) return null;
        id = created.id;
      }
      sessionRef.current = id;
      setSessionId(id);
      client.connect(id);
      return id;
    },
    [client],
  );

  const disconnect = useCallback(() => {
    const id = sessionRef.current;
    client.disconnect();
    sessionRef.current = "";
    setSessionId("");
    if (id) {
      void deleteSession(id).catch(() => {
        // The relay already retired the session (stream closed): 404 is fine.
      });
    }
  }, [client]);

  return { status, sessionId, lastSamples, hops, turnCount, connect, disconnect };
}