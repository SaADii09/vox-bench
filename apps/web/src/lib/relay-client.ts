import type { AudioFrame, RelayStatus } from "@/lib/types";

/**
 * Minimal browser WebSocket client for the Rust relay's `/ws/stream` endpoint.
 *
 * Step 2/3 of the roadmap replaces the stubbed message parsing with the real
 * binary PCM + JSON hop-envelope protocol; this scaffold only establishes the
 * lifecycle (connect / sendFrame / onFrame / disconnect).
 */

export type RelayFrameHandler = (frame: AudioFrame) => void;
export type RelayStatusHandler = (status: RelayStatus) => void;

const DEFAULT_RELAY_URL = process.env.NEXT_PUBLIC_RELAY_URL ?? "http://localhost:8080";

/** Convert an HTTP(S) relay base URL into its ws(s):// stream URL. */
function toStreamUrl(base: string): string {
  const url = new URL(base);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  const path = `${url.pathname.replace(/\/+$/, "")}/ws/stream`;
  return `${url.origin}${path}`;
}

export class RelayClient {
  private readonly url: string;
  private socket: WebSocket | null = null;
  private readonly frameHandlers = new Set<RelayFrameHandler>();
  private readonly statusHandlers = new Set<RelayStatusHandler>();

  constructor(url: string = toStreamUrl(DEFAULT_RELAY_URL)) {
    this.url = url;
  }

  /** Open the relay socket (no-op if already open/connecting). */
  connect(): void {
    if (
      this.socket &&
      (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    const socket = new WebSocket(this.url);
    this.socket = socket;
    socket.onopen = () => this.emitStatus("open");
    socket.onclose = () => {
      this.socket = null;
      this.emitStatus("closed");
    };
    socket.onerror = () => this.emitStatus("error");
    socket.onmessage = (event: MessageEvent<unknown>) => this.handleMessage(event.data);
  }

  /** Subscribe to decoded frames; returns an unsubscribe function. */
  onFrame(handler: RelayFrameHandler): () => void {
    this.frameHandlers.add(handler);
    return () => {
      this.frameHandlers.delete(handler);
    };
  }

  /** Subscribe to connection status changes; returns an unsubscribe function. */
  onStatus(handler: RelayStatusHandler): () => void {
    this.statusHandlers.add(handler);
    return () => {
      this.statusHandlers.delete(handler);
    };
  }

  /** Send one PCM frame upstream (JSON stub until the wire protocol lands). */
  sendFrame(frame: AudioFrame): void {
    if (this.socket?.readyState !== WebSocket.OPEN) return;
    this.socket.send(JSON.stringify(frame));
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
    if (typeof data !== "string") return;
    let frame: AudioFrame;
    try {
      frame = JSON.parse(data) as AudioFrame;
    } catch {
      return;
    }
    for (const handler of this.frameHandlers) handler(frame);
  }

  private emitStatus(status: RelayStatus): void {
    for (const handler of this.statusHandlers) handler(status);
  }
}