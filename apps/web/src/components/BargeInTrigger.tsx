"use client";

import { useEffect, useRef, useState } from "react";

const COOLDOWN_MS = 2000;

interface BargeInTriggerProps {
  /** Called on each accepted trigger (POSTs /v1/chaos/barge-in). */
  onTrigger?: () => void;
  /** True once the relay has confirmed the latch (204) for the current turn. */
  armed?: boolean;
  /** Error text from the last failed trigger (e.g. no session, relay 404). */
  error?: string | null;
}

/**
 * Barge-in test trigger. Firing sends one interruption request to the relay
 * and enforces a 2-second cooldown so a double-click cannot queue duplicate
 * kills. The relay consumes the latch on the next frame it processes for the
 * session and then closes the stream.
 */
export default function BargeInTrigger({ onTrigger, armed = false, error }: BargeInTriggerProps) {
  const [cooling, setCooling] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleClick = (): void => {
    if (cooling) return;
    setCooling(true);
    console.log("voxbench: barge-in triggered (stub, step 2 wires the relay interrupt)");
    onTrigger?.();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setCooling(false);
    }, COOLDOWN_MS);
  };

  return (
    <div className="bargein">
      <button
        type="button"
        className="btn btn--danger"
        onClick={handleClick}
        disabled={cooling}
        data-testid="bargein-trigger"
      >
        {cooling ? "Cooldown…" : "Barge me in"}
      </button>
      <p
        className="bargein__status"
        data-testid="bargein-status"
        data-armed={armed ? "true" : "false"}
      >
        {armed
          ? "Barge-in armed — the relay stops the turn on the next frame it processes for this session."
          : cooling
            ? "Interruption sent — cooldown 2s to prevent duplicate kills."
            : "Sends one barge-in stop to the relay; 2s cooldown between triggers."}
      </p>
      {error && (
        <p className="bargein__error" role="alert" data-testid="bargein-error">
          {error}
        </p>
      )}
    </div>
  );
}