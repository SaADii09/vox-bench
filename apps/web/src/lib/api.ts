/**
 * Typed API wrappers for the VoxBench relay endpoints.
 *
 * All HTTP calls go through the Next.js rewrites declared in
 * `next.config.mjs`, so the browser bundle needs no relay origin:
 *
 *   /api/relay/*  ->  NEXT_PUBLIC_RELAY_URL/:path*
 *   /api/voice/*  ->  NEXT_PUBLIC_VOICE_URL/:path*
 *
 * The shapes below mirror `services/relay-rs/src/api/*` — verify against that
 * code, not against this file, when either side changes.
 */

import type { ChaosConfig } from "@/lib/types";

/** Response of `POST /api/relay/v1/sessions` (201). */
export interface SessionCreated {
  /** Server-assigned session id to carry in `/ws/stream?session=<id>`. */
  id: string;
  /** Effective chaos configuration the session was opened with. */
  chaos: ChaosConfig;
}

/** Response of `GET /api/relay/v1/sessions` (an array of these). */
export interface SessionSummary {
  /** Session id. */
  id: string;
  /** Creation time in nanoseconds since process start. */
  created_at: number;
  /** Active chaos configuration. */
  chaos: ChaosConfig;
  /** Ingested frames recorded so far. */
  hops: number;
}

/** Live chaos configuration (`GET`/`PATCH /api/relay/v1/chaos`). */
export interface ChaosResponse {
  /** Current packet-loss percentage (0–100 at the relay, 0–15 in the panel). */
  packet_loss_pct: number;
  /** Current jitter in milliseconds (0–5000 at the relay). */
  jitter_ms: number;
  /** Whether barge-in is enabled. */
  barge_in_enabled: boolean;
  /** Seed used for deterministic chaos. */
  seed: number;
}

/**
 * Health probe result (`GET /api/voice/health`).
 *
 * The relay/voice `/health` endpoints answer `{"status": "ok", ...}`, so
 * `healthy` is derived (HTTP ok AND status === "ok"); `checked_at` is the
 * client-side probe instant (ns since epoch), never a fabricated server stamp.
 */
export interface HealthResponse {
  /** Whether the service is considered healthy. */
  healthy: boolean;
  /** Human-readable status from the probe. */
  status: string;
  /** Client-side probe timestamp in nanoseconds since the epoch. */
  checked_at: number;
}

/** Error thrown by the wrappers below; `status` is the HTTP status code. */
export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/** Read an error body as text, tolerating an empty body. */
async function errorText(response: Response): Promise<string> {
  const text = await response.text().catch(() => "");
  return text.trim();
}

/**
 * Create a new relay session.
 * POST /api/relay/v1/sessions — 201 with `{id, chaos}`; 400 on an
 * out-of-range chaos body.
 */
export async function createSession(
  chaos?: ChaosConfig,
): Promise<SessionCreated> {
  const response = await fetch("/api/relay/v1/sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(chaos ?? {}),
  });
  if (!response.ok) {
    throw new ApiError(
      `createSession ${response.status}: ${await errorText(response)}`,
      response.status,
    );
  }
  return response.json();
}

/** List every open relay session. GET /api/relay/v1/sessions. */
export async function listSessions(): Promise<SessionSummary[]> {
  const response = await fetch("/api/relay/v1/sessions", {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new ApiError(
      `listSessions ${response.status}: ${await errorText(response)}`,
      response.status,
    );
  }
  return response.json();
}

/**
 * Close a relay session. DELETE /api/relay/v1/sessions/{id} — 204 when it
 * existed (the stream closes with it), 404 otherwise (already closed).
 */
export async function deleteSession(id: string): Promise<void> {
  const response = await fetch(`/api/relay/v1/sessions/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!response.ok && response.status !== 404) {
    throw new ApiError(
      `deleteSession ${response.status}: ${await errorText(response)}`,
      response.status,
    );
  }
}

/**
 * Read the live global chaos config. GET /api/relay/v1/chaos.
 */
export async function getChaos(): Promise<ChaosResponse> {
  const response = await fetch("/api/relay/v1/chaos", {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new ApiError(
      `getChaos ${response.status}: ${await errorText(response)}`,
      response.status,
    );
  }
  return response.json();
}

/**
 * Replace the global chaos config. PATCH /api/relay/v1/chaos — the body must
 * be a full `ChaosConfig`; an out-of-range value answers 400 with
 * `{error, field}` and leaves the live config untouched. A valid patch is
 * applied to every open session too, so the sliders reach live streams.
 * Returns the stored configuration.
 */
export async function patchChaos(
  config: ChaosConfig,
): Promise<ChaosResponse> {
  const response = await fetch("/api/relay/v1/chaos", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(config),
  });
  if (!response.ok) {
    const body = await errorText(response);
    throw new ApiError(`patchChaos ${response.status}: ${body}`, response.status);
  }
  return response.json();
}

/**
 * Arm a session's barge-in latch. POST /api/relay/v1/chaos/barge-in with the
 * JSON body `{session_id}` — 204 when armed, 404 when the session is unknown.
 * The relay consumes the latch on the next frame it processes for the session.
 */
export async function triggerBargeIn(sessionId: string): Promise<void> {
  const response = await fetch("/api/relay/v1/chaos/barge-in", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session_id: sessionId }),
  });
  if (!response.ok) {
    throw new ApiError(
      `triggerBargeIn ${response.status}: ${await errorText(response)}`,
      response.status,
    );
  }
}

/**
 * Probe the voice service's health. GET /api/voice/health.
 *
 * Never throws: a failed probe reports `healthy: false` so the caller can
 * render the cold-start banner instead of crashing on an unreachable host.
 */
export async function relayHealth(): Promise<HealthResponse> {
  const checked_at = Date.now() * 1_000_000;
  try {
    const response = await fetch("/api/voice/health", {
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      return { healthy: false, status: `probe failed (HTTP ${response.status})`, checked_at };
    }
    const data = (await response.json()) as { status?: unknown };
    const status = typeof data.status === "string" ? data.status : "unknown";
    return { healthy: status === "ok", status, checked_at };
  } catch {
    return { healthy: false, status: "probe failed", checked_at };
  }
}