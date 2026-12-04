/**
 * ColdStartBanner — shown when a health probe fails (relay/voice not reachable).
 * Dismissible with a button; re-appears on the next failed probe.
 *
 * Honesty: shows "probe failed" status without fabricating connectivity.
 */
"use client";

import { useEffect } from "react";
import { useHealth } from "@/hooks/useHealth";

/** Re-probe cadence while the dashboard is open (ms). */
const PROBE_INTERVAL_MS = 30_000;

export interface ColdStartBannerProps {
  /** Optional custom message overlay. */
  message?: string;
}

/** Banner shown when the relay/voice health probe fails. */
export default function ColdStartBanner({
  message,
}: ColdStartBannerProps = {}) {
  const { healthy, shouldShowColdStart, dismissBanner, refresh } = useHealth();

  // Probe on mount (and periodically): the banner must disappear by itself
  // once the backends answer, and come back when they stop doing so.
  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => {
      void refresh();
    }, PROBE_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [refresh]);

  if (!shouldShowColdStart) {
    return null;
  }

  return (
    <div className="cold-start-banner" role="status" data-testid="coldstart-banner">
      <div className="cold-start-banner__content">
        <span className="cold-start-banner__icon">⚠️</span>
        <span className="cold-start-banner__text">
          {" "}
          {message || "Relay or voice service unavailable — "}
          {healthy ? "recovered" : "probe failing"}
        </span>
        <button
          className="cold-start-banner__dismiss"
          onClick={dismissBanner}
          aria-label="Dismiss cold-start banner"
        >
         Dismiss
        </button>
      </div>
    </div>
  );
}