import { decodeInt16Frame } from "@/lib/pcm";
import type { HopTimestamps, RelayStatus } from "@/lib/types";

/**
 * Browser WebSocket client for the Rust relay's `/ws/stream` endpoint.
 *
 * Wire contract (see `services/relay-rs/src/relay/ws.rs`):
 *
 * - The connection requires `?session=<id>` (a missing/unknown session is
 *   answered with 404 before any upgrade).
 * - Upstream frames MUST be exactly one 960-byte binary PCM frame; anything
 *   else closes the stream with RFC 6455 code 1003.
 * - Downstream, each echoed 20 ms frame is a binary message, followed by a
 *   JSON `HopTimestamps` text frame (`METADATA_INTERVAL = 1`).
 * - A barge-in stop arrives as a JSON frame carrying only
 *   `barge_in_stop_ns` (and `ingest_ns`), immediately before the close.
 */

export type RelayFrameHandler = (samples: Float32Array) => void;
export type RelayHopsHandler = (hops: HopTimestamps) => void;
export type RelayStatusHandler = (status: RelayStatus) => void;

const DEFAULT_RELAY_URL = process.env.NEXT_PUBLIC_RELAY_URL ?? "http://localhost:8080";

/** Convert an HTTP(S) relay base URL into its ws(s):// stream URL. */
function toStreamUrl(base: string): string {
  const url = new URL(base);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  const path = `${url.pathname.replace(/\/+$/, "")}/ws/stream`;
  return `${url.origin}${path}`;
}

/** Parse one downstream JSON text frame; null when it is not a hop record. */
function parseHops(raw: string): HopTimestamps | null {
  try {
    const value = JSON.parse(raw) as Partial<HopTimestamps>;
    const { ingest_ns, vad_end_ns, first_token_ns, first_audio_ns, barge_in_stop_ns } = value;
    if (
      typeof ingest_ns !== "number" ||
      typeof vad_end_ns !== "number" ||
      typeof first_token_ns !== "number" ||
      typeof first_audio_ns !== "number" ||
      typeof barge_in_stop_ns !== "number"
    ) {
      return null;
    }
    return { ingest_ns, vad_end_ns, first_token_ns, first_audio_ns, barge_in_stop_ns };
  } catch {
    return null;
  }
}

export class RelayClient {
  private readonly url: string;
  private socket: WebSocket | null = null;
  private readonly frameHandlers = new Set<RelayFrameHandler>();
  private readonly hopsHandlers = new Set<RelayHopsHandler>();
  private readonly statusHandlers = new Set<RelayStatusHandler>();

  constructor(url: string = toStreamUrl(DEFAULT_RELAY_URL)) {
    this.url = url;
  }

  /** Open the relay socket for one session (no-op if already open/connecting). */
  connect(sessionId: string): void {
    if (
      this.socket &&
      (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    const socket = new WebSocket(`${this.url}?session=${encodeURIComponent(sessionId)}`);
    socket.binaryType = "arraybuffer";
    this.socket = socket;
    socket.onopen = () => this.emitStatus("open");
    socket.onclose = () => {
      this.socket = null;
      this.emitStatus("closed");
    };
    socket.onerror = () => this.emitStatus("error");
    socket.onmessage = (event: MessageEvent<unknown>) => this.handleMessage(event.data);
  }

  /** Subscribe to decoded PCM frames; returns an unsubscribe function. */
  onFrame(handler: RelayFrameHandler): () => void {
    this.frameHandlers.add(handler);
    return () => {
      this.frameHandlers.delete(handler);
    };
  }

  /** Subscribe to hop-timestamp records; returns an unsubscribe function. */
  onHops(handler: RelayHopsHandler): () => void {
    this.hopsHandlers.add(handler);
    return () => {
      this.hopsHandlers.delete(handler);
    };
  }

  /** Subscribe to connection status changes; returns an unsubscribe function. */
  onStatus(handler: RelayStatusHandler): () => void {
    this.statusHandlers.add(handler);
    return () => {
      this.statusHandlers.delete(handler);
    };
  }

  /** Send one upstream 960-byte PCM frame (ignored unless the socket is open). */
  sendPcmFrame(payload: Uint8Array): void {
    if (this.socket?.readyState !== WebSocket.OPEN || payload.length !== 960) return;
    this.socket.send(payload);
  }

  /** Close the relay socket if open. */
  disconnect(): void {
    this.socket?.close();
    this.socket = null;
  }

  /** Current socket status, mapped to the shared `RelayStatus` union. */
  get status(): RelayStatus {
    if (!this.socket) return "idle";
    switch (this.socket.readyState) {
      case WebSocket.CONNECTING:
        return "connecting";
      case WebSocket.OPEN:
        return "open";
      default:
        return "closed";
    }
  }

  private handleMessage(data: unknown): void {
    if (typeof data === "string") {
      const hops = parseHops(data);
      if (hops) {
        for (const handler of this.hopsHandlers) handler(hops);
      }
      return;
    }
    if (data instanceof ArrayBuffer) {
      let samples: Float32Array;
      try {
        samples = decodeInt16Frame(new Uint8Array(data));
      } catch {
        return;
      }
      for (const handler of this.frameHandlers) handler(samples);
    }
  }

  private emitStatus(status: RelayStatus): void {
    for (const handler of this.statusHandlers) handler(status);
  }
}