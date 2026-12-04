"use client";

import { useCallback, useState } from "react";
import {
  getChaos,
  patchChaos,
  triggerBargeIn as apiTriggerBargeIn,
  type ChaosResponse,
} from "@/lib/api";

export interface UseChaosResult {
  /** Current chaos config. */
  config: ChaosResponse | null;
  /** Whether the chaos request is in-flight. */
  loading: boolean;
  /** Error message from the last failed request, or null. */
  error: string | null;
  /** Refresh the chaos state from the server. */
  refresh: () => Promise<void>;
  /** Apply a partial chaos config patch. */
  applyPatch: (partial: Partial<ChaosResponse>) => Promise<void>;
  /** Trigger a barge-in interruption. */
  triggerBargeIn: (sessionId: string) => Promise<{ accepted: boolean; ingest_ns: number; stop_ns: number } | null>;
}

/** Hook for deterministic chaos controls (wired to /api/relay/v1/chaos). */
export function useChaos(sessionId?: string): UseChaosResult {
  const [config, setConfig] = useState<ChaosResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (): Promise<void> => {
    if (!sessionId) return;
    setLoading(true);
    setError(null);
    try {
      const result = await getChaos({ session_id: sessionId });
      setConfig(result);
    } catch (e) {
      setError((e as Error).message ?? "unknown error");
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  const applyPatch = useCallback(
    async (partial: Partial<ChaosResponse>): Promise<void> => {
      if (!sessionId) return;
      setLoading(true);
      setError(null);
      try {
        const result = await patchChaos({ session_id: sessionId }, partial);
        setConfig(result.config);
      } catch (e) {
        setError((e as Error).message ?? "unknown error");
      } finally {
        setLoading(false);
      }
    },
    [sessionId]
  );

  const triggerBargeIn = useCallback(
    async (sid: string): Promise<{ accepted: boolean; ingest_ns: number; stop_ns: number } | null> => {
      if (!sid) return null;
      setLoading(true);
      setError(null);
      try {
        const result = await apiTriggerBargeIn({ session_id: sid });
        setConfig(
          result ? { ...config, barge_in_enabled: result.accepted } as ChaosResponse : config,
        );
        return result;
      } catch (e) {
        setError((e as Error).message ?? "unknown error");
        return null;
      } finally {
        setLoading(false);
      }
    },
    [config]
  );

  return { config, loading, error, refresh, applyPatch, triggerBargeIn };
}