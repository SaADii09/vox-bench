/**
 * ColdStartBanner — shown when a health probe fails (relay/voice not reachable).
 * Dismissible with a button; re-appears on the next failed probe.
 *
 * Honesty: shows "probe failed" status without fabricating connectivity.
 */
"use client";

import { useHealth } from "@/hooks/useHealth";

export interface ColdStartBannerProps {
  /** Optional custom message overlay. */
  message?: string;
}

/** Banner shown when the relay/voice health probe fails. */
export default function ColdStartBanner({
  message,
}: ColdStartBannerProps = {}) {
  const { healthy, shouldShowColdStart, dismissBanner } = useHealth();

  if (!shouldShowColdStart) {
    return null;
  }

  return (
    <div className="cold-start-banner">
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