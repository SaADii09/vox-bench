/**
 * Typed API wrappers for VoxBench relay & voice endpoints.
 *
 * HTTP API calls go through Next.js rewrites:
 *   /api/relay/*  →  NEXT_PUBLIC_RELAY_URL/:path*
 *   /api/voice/*  →  NEXT_PUBLIC_VOICE_URL/:path*
 *
 * All functions are designed for the browser (no Node fs, no fetch
 * dependencies — we use the native fetch API available in the Next.js
 * runtime and browser environments).
 */

/** Response from POST /api/relay/v1/sessions */
export interface SessionCreated {
  /** Server-assigned session identifier. */
  session_id: string;
  /** WebSocket URL the client should connect to (includes ?session=<id>). */
  ws_url: string;
}

/** Response from GET /api/relay/v1/chaos */
export interface ChaosResponse {
  /** Current packet-loss percentage (0-15). */
  packet_loss_pct: number;
  /** Current jitter in milliseconds (0-500). */
  jitter_ms: number;
  /** Whether barge-in is enabled. */
  barge_in_enabled: boolean;
  /** Seed used for deterministic chaos. */
  seed: number;
}

/** Response from PATCH /api/relay/v1/chaos */
export interface ChaosPatchResponse {
  success: boolean;
  /** Updated chaos config after the patch. */
  config: ChaosResponse;
}

/** Response from POST /api/relay/v1/chaos/barge-in */
export interface BargeInResponse {
  /** Whether the barge-in was accepted. */
  accepted: boolean;
  /** Ingest timestamp (ns) at the moment barge-in fired. */
  ingest_ns: number;
  /** Stop timestamp (ns) when barge-in was terminated. */
  stop_ns: number;
}

/** Response from GET /api/voice/health or similar health probe. */
export interface HealthResponse {
  /** Whether the service is considered healthy. */
  healthy: boolean;
  /** Human-readable status message. */
  status: string;
  /** Timestamp of the health check (ns). */
  checked_at: number;
}

/** Query parameters for session creation. */
export interface CreateSessionParams {
  /** Optional caller label/name. */
  label?: string;
}

/** Query parameters for chaos status check. */
export interface ChaosCheckParams {
  /** Session ID to check chaos state for. */
  session_id: string;
}

/** Query parameters for barge-in trigger. */
export interface BargeInParams {
  /** Session ID to trigger barge-in on. */
  session_id: string;
}

/**
 * Create a new relay session.
 * POST /api/relay/v1/sessions
 */
export async function createSession(
  params: CreateSessionParams = {},
): Promise<SessionCreated> {
  const body = params.label !== undefined ? { label: params.label } : {};
  const res = await fetch("/api/relay/v1/sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`createSession ${res.status}: ${txt}`);
  }
  return res.json();
}

/**
 * Get current chaos state for a session.
 * GET /api/relay/v1/chaos?session_id=<id>
 */
export async function getChaos(params: ChaosCheckParams): Promise<ChaosResponse> {
  const res = await fetch(
    `/api/relay/v1/chaos?session_id=${encodeURIComponent(params.session_id)}`,
    { headers: { Accept: "application/json" } },
  );
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`getChaos ${res.status}: ${txt}`);
  }
  return res.json();
}

/**
 * Patch chaos config for a session.
 * PATCH /api/relay/v1/chaos?session_id=<id>
 */
export async function patchChaos(
  params: ChaosCheckParams,
  partial: Partial<ChaosResponse>,
): Promise<ChaosPatchResponse> {
  const res = await fetch(
    `/api/relay/v1/chaos?session_id=${encodeURIComponent(params.session_id)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(partial),
    },
  );
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`patchChaos ${res.status}: ${txt}`);
  }
  return res.json();
}

/**
 * Trigger barge-in for a session.
 * POST /api/relay/v1/chaos/barge-in?session_id=<id>
 */
export async function triggerBargeIn(
  params: BargeInParams,
): Promise<BargeInResponse> {
  const res = await fetch(
    `/api/relay/v1/chaos/barge-in?session_id=${encodeURIComponent(params.session_id)}`,
    { method: "POST" },
  );
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`triggerBargeIn ${res.status}: ${txt}`);
  }
  return res.json();
}

/**
 * Probe voice/relay health.
 * GET /api/voice/health (or relay health endpoint).
 */
export async function relayHealth(): Promise<HealthResponse> {
  const res = await fetch("/api/voice/health", {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`relayHealth ${res.status}: ${txt}`);
  }
  return res.json();
}

/**
 * Probe voice health with a 30-second interval loop.
 * Returns an async generator that yields HealthResponse on each probe,
 * or null on failure (caller can check the `healthy` flag).
 */
export async function* useHealthProbe(
  intervalMs: number = 30_000,
): AsyncGenerator<HealthResponse | null> {
  while (true) {
    try {
      const health = await relayHealth();
      yield health;
    } catch (e) {
      yield null;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}