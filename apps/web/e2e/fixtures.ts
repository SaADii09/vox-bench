import { test as base, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

/**
 * Shared E2E plumbing for the VoxBench dashboard specs.
 *
 * The bench relay (`services/relay-rs/src/bin/bench.rs`) serves the standard
 * relay router with the virtual mock-latency pipeline armed, so every
 * connection that streams 960-byte binary frames gets them back with
 * deterministic hop stamps: VAD 50 ms, STT+LLM 300 ms, TTS 150 ms
 * (TTFA 500 ms total).
 */

/** Relay base URL the fixture drives; the orchestrator sets E2E_RELAY_URL. */
export const RELAY_URL = process.env.E2E_RELAY_URL ?? "http://127.0.0.1:8080";

/** Next.js base URL the specs drive; the orchestrator sets E2E_BASE_URL. */
export const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

/** Wire protocol constants (relay `audio::frame` / `relay::ws`). */
export const FRAME_BYTES = 960;
export const SAMPLES_PER_FRAME = 480;
export const SAMPLE_RATE_HZ = 24_000;
/** Probe tone the specs stream (Hz). */
export const PROBE_TONE_HZ = 440;

/** Deterministic per-session chaos used by the specs. */
export const SPEC_CHAOS = {
  jitter_ms: 0,
  packet_loss_pct: 0,
  barge_in_enabled: true,
  seed: 3235822,
} as const;

/** Hop record as the relay serializes it (`HopTimestamps`, all fields ns). */
export interface RelayHops {
  ingest_ns: number;
  vad_end_ns: number;
  first_token_ns: number;
  first_audio_ns: number;
  barge_in_stop_ns: number;
}

/** Live chaos config as `GET /v1/chaos` returns it. */
export interface ChaosConfigResponse {
  jitter_ms: number;
  packet_loss_pct: number;
  barge_in_enabled: boolean;
  seed: number;
}

/** One summary of an open relay session (`GET /v1/sessions` entry). */
export interface SessionSummary {
  id: string;
  created_at: number;
  chaos: ChaosConfigResponse;
  hops: number;
}

/** Convert an HTTP(S) relay base URL into its ws(s):// stream URL. */
function toWsUrl(base: string): string {
  const url = new URL(base);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}/ws/stream`;
}

/**
 * One deterministic 960-byte PCM16 frame: a `PROBE_TONE_HZ + seq` sine at
 * 24 kHz — exactly the frame size the relay's `/ws/stream` accepts (anything
 * else closes the stream with RFC 6455 code 1003).
 */
export function pcmFrame(seq = 0): Uint8Array {
  const bytes = new Uint8Array(FRAME_BYTES);
  const view = new DataView(bytes.buffer);
  const amplitude = 16384; // ~0.5 full scale
  const freq = PROBE_TONE_HZ + seq;
  for (let i = 0; i < SAMPLES_PER_FRAME; i += 1) {
    const sample = Math.round(Math.sin((2 * Math.PI * freq * i) / SAMPLE_RATE_HZ) * amplitude);
    view.setInt16(i * 2, Math.max(-32768, Math.min(32767, sample)), true);
  }
  return bytes;
}

/** Read a response body as JSON, throwing with the status on failure. */
async function readJson<T>(response: Response, label: string): Promise<T> {
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${label} -> ${response.status}: ${text}`);
  }
  return JSON.parse(text) as T;
}

/** Fetch the relay's live global chaos config. */
export async function fetchChaos(): Promise<ChaosConfigResponse> {
  return readJson<ChaosConfigResponse>(await fetch(`${RELAY_URL}/v1/chaos`), "GET /v1/chaos");
}

/** Replace the relay's global chaos config; returns the stored config. */
export async function patchChaos(
  config: ChaosConfigResponse,
): Promise<ChaosConfigResponse> {
  const response = await fetch(`${RELAY_URL}/v1/chaos`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(config),
  });
  return readJson<ChaosConfigResponse>(response, "PATCH /v1/chaos");
}

/** List every open relay session. */
export async function listSessions(): Promise<SessionSummary[]> {
  return readJson<SessionSummary[]>(await fetch(`${RELAY_URL}/v1/sessions`), "GET /v1/sessions");
}

/** Per-hop durations in ms derived from one relay hop record. */
export function hopDurationsMs(hops: RelayHops): {
  total: number;
  vad: number;
  sttLlm: number;
  tts: number;
} {
  const nsToMs = (ns: number): number => ns / 1_000_000;
  return {
    total: nsToMs(hops.first_audio_ns - hops.ingest_ns),
    vad: nsToMs(hops.vad_end_ns - hops.ingest_ns),
    sttLlm: nsToMs(hops.first_token_ns - hops.vad_end_ns),
    tts: nsToMs(hops.first_audio_ns - hops.first_token_ns),
  };
}

/** Parse the measured half of the waterfall-summary line the dashboard renders. */
export function parseSummary(text: string): {
  total: number;
  vad: number;
  sttLlm: number;
  tts: number;
} | null {
  const match =
    /TTFA\s+([\d.]+)\s*ms\s*·\s*VAD\s+([\d.]+)\s*·\s*STT\+LLM\s+([\d.]+)\s*·\s*TTS\s+([\d.]+)/.exec(
      text,
    );
  if (!match) return null;
  return {
    total: Number(match[1]),
    vad: Number(match[2]),
    sttLlm: Number(match[3]),
    tts: Number(match[4]),
  };
}

/**
 * Assert one turn matches the offline-mock pipeline budget the bench relay
 * runs with (VAD 50 / STT+LLM 300 / TTS 150 ms => 500 ms TTFA), within the
 * ±5 ms scheduling tolerance.
 */
export function expectMockPipelineHops(hops: RelayHops): void {
  const d = hopDurationsMs(hops);
  expect(d.total).toBeGreaterThanOrEqual(495);
  expect(d.total).toBeLessThanOrEqual(505);
  expect(d.vad).toBeGreaterThanOrEqual(45);
  expect(d.vad).toBeLessThanOrEqual(55);
  expect(d.sttLlm).toBeGreaterThanOrEqual(295);
  expect(d.sttLlm).toBeLessThanOrEqual(305);
  expect(d.tts).toBeGreaterThanOrEqual(145);
  expect(d.tts).toBeLessThanOrEqual(155);
}

/** Same budget, asserted on values already parsed out of the DOM summary. */
export function expectMockPipelineSummary(parsed: {
  total: number;
  vad: number;
  sttLlm: number;
  tts: number;
}): void {
  expect(parsed.total).toBeGreaterThanOrEqual(495);
  expect(parsed.total).toBeLessThanOrEqual(505);
  expect(parsed.vad).toBeGreaterThanOrEqual(45);
  expect(parsed.vad).toBeLessThanOrEqual(55);
  expect(parsed.sttLlm).toBeGreaterThanOrEqual(295);
  expect(parsed.sttLlm).toBeLessThanOrEqual(305);
  expect(parsed.tts).toBeGreaterThanOrEqual(145);
  expect(parsed.tts).toBeLessThanOrEqual(155);
}

/** Move a range slider to `value` with real key presses (step-aware). */
export async function setRangeValue(
  locator: import("@playwright/test").Locator,
  min: number,
  max: number,
  step: number,
  value: number,
): Promise<void> {
  const current = Number(await locator.inputValue());
  if (current === value) return;
  expect(value, `target ${value} is inside the slider range`).toBeGreaterThanOrEqual(min);
  expect(value).toBeLessThanOrEqual(max);
  expect((value - min) % step, `target ${value} is reachable from ${min} in ${step} steps`).toBe(0);
  await locator.focus();
  const presses = Math.abs(value - current) / step;
  const key = value > current ? "ArrowRight" : "ArrowLeft";
  for (let i = 0; i < presses; i += 1) {
    await locator.press(key);
  }
  await expect(locator).toHaveValue(String(value));
}

/** Wait for the dashboard's stream to reach a target relay status. */
export async function waitForRelayStatus(
  page: Page,
  status: "idle" | "connecting" | "open" | "closed" | "error",
): Promise<void> {
  await expect(page.getByTestId("relay-status")).toContainText(`status: ${status}`, {
    timeout: 15_000,
  });
}

/** One inbound relay message, tagged by frame type. */
type RelayMessage =
  | { kind: "binary"; data: ArrayBuffer }
  | { kind: "text"; text: string };

/**
 * Node-side relay WebSocket driver: one session, one binary stream.
 *
 * The socket reads its own echoes only — the relay loops each connection's
 * inbound frames back to that same connection through the virtual pipeline —
 * so the fixture and the dashboard observe their own streams independently.
 */
export class RelayDriver {
  readonly sessionId: string;

  private readonly socket: WebSocket;

  private readonly incoming: RelayMessage[] = [];

  /**
   * Number of messages the reader has already consumed out of `incoming`.
   *
   * `readUntilMetadata` reads through a cursor instead of shifting the array,
   * so "the buffer is non-empty" must never be mistaken for "a NEW message
   * arrived": the waiter only wakes once `incoming.length` passes this mark.
   * Without it an already-buffered (but consumed) message resolves the waiter
   * synchronously, the reader spins a chain of microtasks, and the socket's
   * in-flight 'message' events never get delivered to the event loop.
   */
  private consumed = 0;

  private readonly waiters: Array<() => void> = [];

  private closed = false;

  private constructor(sessionId: string, socket: WebSocket) {
    this.sessionId = sessionId;
    this.socket = socket;
    socket.addEventListener("message", (event: MessageEvent) => {
      const data = event.data as ArrayBuffer | string;
      this.incoming.push(
        typeof data === "string"
          ? { kind: "text", text: data }
          : { kind: "binary", data },
      );
      this.flushWaiters();
    });
    socket.addEventListener("close", () => {
      this.closed = true;
      this.flushWaiters();
    });
  }

  /** Create a session on the relay and open its stream socket. */
  static async open(): Promise<RelayDriver> {
    const response = await fetch(`${RELAY_URL}/v1/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(SPEC_CHAOS),
    });
    const created = await readJson<{ id: string; chaos: ChaosConfigResponse }>(
      response,
      "POST /v1/sessions",
    );
    expect(response.status, "POST /v1/sessions answers 201").toBe(201);
    expect(created.id, "session id is a non-empty uuid").toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );

    const socket = new WebSocket(
      `${toWsUrl(RELAY_URL)}?session=${encodeURIComponent(created.id)}`,
    );
    socket.binaryType = "arraybuffer";
    await new Promise<void>((resolve, reject) => {
      const onOpen = (): void => {
        socket.removeEventListener("error", onError);
        resolve();
      };
      const onError = (): void => {
        socket.removeEventListener("open", onOpen);
        reject(new Error(`relay stream socket failed to open for ${created.id}`));
      };
      socket.addEventListener("open", onOpen, { once: true });
      socket.addEventListener("error", onError, { once: true });
    });
    return new RelayDriver(created.id, socket);
  }

  /** True once the relay has closed this stream. */
  get isClosed(): boolean {
    return this.closed;
  }

  /** Send one deterministic 960-byte PCM frame upstream. */
  pushPcmFrame(seq = 0): void {
    expect(this.socket.readyState, "stream socket is open before pushing").toBe(WebSocket.OPEN);
    this.socket.send(pcmFrame(seq));
  }

  /** Drop every message received so far (used between assertions). */
  drain(): void {
    this.incoming.length = 0;
    this.consumed = 0;
  }

  /**
   * Read messages until `count` JSON hop records have been collected.
   * Binary echoes seen along the way are counted and returned too.
   *
   * The reader advances `this.consumed` (the shared cursor) rather than a
   * local one, so a later call continues where the previous one stopped
   * instead of re-reading (and re-counting) old messages. When nothing new
   * is buffered the loop parks on `nextMessage`, whose waiter is flushed by
   * the socket's 'message' listener — the Node event loop keeps running, so
   * frames still in flight on the wire are delivered on time.
   */
  async readUntilMetadata(
    count: number,
    timeoutMs = 20_000,
  ): Promise<{ hops: RelayHops[]; binaryFrames: number }> {
    const deadline = Date.now() + timeoutMs;
    const hops: RelayHops[] = [];
    let binaryFrames = 0;

    while (hops.length < count) {
      while (this.consumed < this.incoming.length && hops.length < count) {
        const message = this.incoming[this.consumed];
        this.consumed += 1;
        if (message.kind === "binary") {
          binaryFrames += 1;
          continue;
        }
        hops.push(JSON.parse(message.text) as RelayHops);
      }
      if (hops.length >= count) break;
      if (Date.now() > deadline) {
        throw new Error(
          `only ${hops.length}/${count} hop metadata frames arrived within ${timeoutMs} ms`,
        );
      }
      await this.nextMessage(deadline);
    }
    return { hops, binaryFrames };
  }

  /** Close the stream socket and retire the session on the relay. */
  async close(): Promise<void> {
    if (
      this.socket.readyState === WebSocket.OPEN ||
      this.socket.readyState === WebSocket.CONNECTING
    ) {
      this.socket.close();
    }
    const response = await fetch(`${RELAY_URL}/v1/sessions/${this.sessionId}`, {
      method: "DELETE",
    });
    // 204 when the session was live, 404 when a barge-in already retired it.
    expect([204, 404]).toContain(response.status);
  }

  private nextMessage(deadline: number): Promise<void> {
    // Resolve ONLY for a message beyond the reader's cursor. Resolving for a
    // merely non-empty buffer (an already-consumed leftover) returns an
    // immediately-resolved promise; the reader's `await` then spins
    // microtasks and starves the socket's 'message' delivery, so frames
    // still in flight never arrive and the read times out.
    if (this.incoming.length > this.consumed) return Promise.resolve();
    if (this.closed) {
      return Promise.reject(new Error("relay stream closed before enough metadata arrived"));
    }
    return new Promise<void>((resolve, reject) => {
      const wake = (): void => {
        clearTimeout(timer);
        const index = this.waiters.indexOf(wake);
        if (index >= 0) this.waiters.splice(index, 1);
        resolve();
      };
      const timer = setTimeout(() => {
        const index = this.waiters.indexOf(wake);
        if (index >= 0) this.waiters.splice(index, 1);
        reject(new Error(`timed out waiting for a relay message (deadline ${deadline})`));
      }, Math.max(1, deadline - Date.now()));
      this.waiters.push(wake);
    });
  }

  private flushWaiters(): void {
    const pending = this.waiters.splice(0, this.waiters.length);
    for (const waiter of pending) waiter();
  }
}

/**
 * Playwright fixture: one relay session + stream per test, torn down after.
 * (`use` here is Playwright's fixture callback, not a React hook — hence the
 * scoped rule disable.)
 */
/* eslint-disable react-hooks/rules-of-hooks -- Playwright fixture API */
export const test = base.extend<{ relaySession: RelayDriver }>({
  relaySession: async ({}, use) => {
    const driver = await RelayDriver.open();
    await use(driver);
    await driver.close();
  },
});
/* eslint-enable react-hooks/rules-of-hooks */

export { expect };