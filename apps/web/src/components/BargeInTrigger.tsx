"use client";

import { useEffect, useRef, useState } from "react";

const COOLDOWN_MS = 2000;

interface BargeInTriggerProps {
  /** Called on each accepted trigger (stub in Step 1). */
  onTrigger?: () => void;
}

/**
 * Barge-in test trigger. Firing sends one interruption request to the relay
 * (stubbed in Step 1) and enforces a 2-second cooldown so a double-click
 * cannot queue duplicate kills.
 */
export default function BargeInTrigger({ onTrigger }: BargeInTriggerProps) {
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
      <p className="bargein__status">
        {cooling
          ? "Interruption sent — cooldown 2s to prevent duplicate kills."
          : "Sends one barge-in stop to the relay; 2s cooldown between triggers."}
      </p>
    </div>
  );
}