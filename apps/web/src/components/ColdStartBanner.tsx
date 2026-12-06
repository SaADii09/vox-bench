"use client";

/**
 * ColdStartBanner — shown when a health probe fails (relay/voice not reachable).
 * Dismissible with a button; re-appears on the next failed probe.
 *
 * Honesty: shows "probe failed" status without fabricating connectivity.
 */

// SVG warning triangle — used when the ⚠️ emoji would otherwise appear.
 // aria-hidden: the text carries the meaning; the triangle is a visual indicator.
const WarningTriangle = () => {
  // The fill is resolved from the --vx-warn token at paint time (same pattern
  // as the canvases), so a palette change reaches this icon too.
  const warn =
    typeof window === "undefined"
      ? "#FFB454"
      : getComputedStyle(document.documentElement).getPropertyValue("--vx-warn").trim() ||
        "#FFB454";

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      role="img"
      width="14"
      height="14"
      viewBox="0 0 16 16"
      style={{ display: "inline-block", verticalAlign: "middle" }}
    >
      <path
        fill={warn}
        d="M1 2.5a.5.5 0 0 1 .5-.5h11.9a.5.5 0 0 1 .32.18l3.375 5.7a.5.5 0 0 1-.12.82l-3.375 5.7a.6.6 0 0 1-.67-.56H2.5a.5.5 0 0 1-.5-.5V2.5z"
      />
    </svg>
  );
};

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
        <WarningTriangle />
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