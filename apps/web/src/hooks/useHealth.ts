"use client";

import { useCallback, useState } from "react";
import { relayHealth } from "@/lib/api";

export interface UseHealthResult {
  /** Whether the service is currently healthy. */
  healthy: boolean;
  /** Human-readable status message from the last health check. */
  status: string;
  /** Timestamp of the last health check (ns), or null. */
  checkedAt: number | null;
  /** Whether a health probe is in-flight. */
  probing: boolean;
  /** Refresh the health check immediately. */
  refresh: () => Promise<HealthResponse | null>;
  /** Dismiss the cold-start banner. */
  dismissBanner: () => void;
  /** Whether the cold-start banner should be shown (healthy is false and not dismissed). */
  shouldShowColdStart: boolean;
}

export interface HealthResponse {
  /** Whether the service is considered healthy. */
  healthy: boolean;
  /** Human-readable status message. */
  status: string;
  /** Timestamp of the health check (ns). */
  checked_at: number;
}

/** React hook that probes service health every 30 seconds.
 * Shows a ColdStartBanner when a health probe fails.
 */
export function useHealth(): UseHealthResult {
  const [healthy, setHealthy] = useState(false);
  const [status, setStatus] = useState<string>("");
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [probing, setProbing] = useState(false);
  const [coldStartDismissed, setColdStartDismissed] = useState(false);

  const dismissBanner = useCallback(() => {
    setColdStartDismissed(true);
  }, []);

  /** Whether the cold-start banner should be shown. */
  const shouldShowColdStart = !healthy && !coldStartDismissed;

  const refresh = useCallback(async (): Promise<HealthResponse | null> => {
    setProbing(true);
    try {
      const result = await relayHealth();
      if (result.healthy) {
        setHealthy(true);
        setStatus(result.status);
        setCheckedAt(result.checked_at);
      } else {
        setHealthy(false);
        setStatus(result.status);
        setCheckedAt(result.checked_at);
      }
      return result;
    } catch (e) {
      setHealthy(false);
      setStatus("probe failed");
      setCheckedAt(null);
      return null;
    } finally {
      setProbing(false);
    }
  }, []);

  return {
    healthy,
    status,
    checkedAt,
    probing,
    refresh,
    dismissBanner,
    shouldShowColdStart,
  };
}