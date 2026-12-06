"use client";

import { useCallback, useEffect, useState } from "react";
import { getChaos, patchChaos, type ChaosResponse } from "@/lib/api";
import {
  PANEL_JITTER_MAX_MS,
  PANEL_PACKET_LOSS_MAX,
  type ChaosConfig,
} from "@/lib/types";

/** How often the panel re-reads the relay's global chaos config (ms). */
const CHAOS_POLL_MS = 2_000;

export interface UseChaosResult {
  /** Current chaos config as stored by the relay, or null before the first read. */
  config: ChaosResponse | null;
  /** Whether the last chaos request failed (e.g. the relay's 400 rejection). */
  error: string | null;
  /** Reload the live config from the relay. */
  refresh: () => Promise<void>;
  /** Push a full config to the relay; surfaces the relay's error on 400. */
  apply: (config: ChaosConfig) => Promise<void>;
}

/**
 * Honest wording for a stored config the panel cannot express: the relay's
 * limits are wider (0-100% loss, 0-5000 ms jitter) than the instrument's
 * sliders, and other clients can PATCH the global config at any time. This is
 * an out-of-range notice, not a relay rejection.
 */
function outOfRangeNote(config: ChaosResponse): string | null {
  if (config.packet_loss_pct > PANEL_PACKET_LOSS_MAX || config.packet_loss_pct < 0) {
    return `Relay is running packet loss ${config.packet_loss_pct}%, outside this panel's ${PANEL_PACKET_LOSS_MAX}% slider range`;
  }
  if (config.jitter_ms > PANEL_JITTER_MAX_MS || config.jitter_ms < 0) {
    return `Relay is running ${config.jitter_ms} ms jitter, outside this panel's ${PANEL_JITTER_MAX_MS} ms slider range`;
  }
  return null;
}

/** Hook for the deterministic chaos controls (wired to /api/relay/v1/chaos). */
export function useChaos(): UseChaosResult {
  const [config, setConfig] = useState<ChaosResponse | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);

  const refresh = useCallback(async (): Promise<void> => {
    try {
      setConfig(await getChaos());
      setRequestError(null);
    } catch (e) {
      setRequestError((e as Error).message ?? "unknown error");
    }
  }, []);

  const apply = useCallback(async (next: ChaosConfig): Promise<void> => {
    try {
      setConfig(await patchChaos(next));
      setRequestError(null);
    } catch (e) {
      setRequestError((e as Error).message ?? "unknown error");
    }
  }, []);

  // Keep the panel in sync with the relay: another bench client can replace
  // the global config at any moment, and this dashboard shows what is live.
  // The first read is deferred a tick so the state update is never
  // synchronous with the effect (no cascading render).
  //
  // The poll is paused while the tab is hidden (a backgrounded dashboard has
  // nothing to update) and resumes — with one immediate refresh — when the tab
  // becomes visible again, so the panel never shows a stale global config.
  useEffect(() => {
    let id: number | null = null;

    const startPolling = (): void => {
      if (id !== null) return;
      id = window.setInterval(() => {
        void refresh();
      }, CHAOS_POLL_MS);
    };

    const stopPolling = (): void => {
      if (id === null) return;
      window.clearInterval(id);
      id = null;
    };

    const handleVisibilityChange = (): void => {
      if (document.hidden) {
        stopPolling();
        return;
      }
      // Visible again: catch up immediately, then resume the usual cadence.
      void refresh();
      startPolling();
    };

    const first = window.setTimeout(() => {
      void refresh();
    }, 0);

    if (!document.hidden) {
      startPolling();
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.clearTimeout(first);
      stopPolling();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [refresh]);

  // A relay rejection wins; otherwise an out-of-panel-range stored value.
  const error = requestError ?? (config ? outOfRangeNote(config) : null);

  return { config, error, refresh, apply };
}