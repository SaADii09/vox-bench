"use client";

import { useCallback, useEffect, useState } from "react";
import BargeInTrigger from "@/components/BargeInTrigger";
import ChaosControls from "@/components/ChaosControls";
import ColdStartBanner from "@/components/ColdStartBanner";
import WaveformCanvas from "@/components/WaveformCanvas";
import WaterfallChart from "@/components/WaterfallChart";
import { triggerBargeIn } from "@/lib/api";
import { useChaos } from "@/hooks/useChaos";
import { useRelay } from "@/hooks/useRelay";
import type { ChaosConfig } from "@/lib/types";

export default function HomePage() {
  const { status, sessionId, lastSamples, hops, turnCount, connect, disconnect } = useRelay();
  const { config: liveChaos, error: chaosError, apply: applyChaos } = useChaos();
  const [bargeInError, setBargeInError] = useState<string | null>(null);
  const [bargeInArmed, setBargeInArmed] = useState(false);

  // A pre-opened session can be joined straight from the URL (`?session=<id>`),
  // which is how the E2E suite attaches the dashboard to its fixture session.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const join = params.get("session");
    if (join) void connect(join);
  }, [connect]);

  const handleApply = useCallback(
    (config: ChaosConfig) => {
      void applyChaos(config);
    },
    [applyChaos],
  );

  const handleBargeIn = useCallback(() => {
    setBargeInError(null);
    if (!sessionId) {
      setBargeInError("No relay session is open — connect first.");
      return;
    }
    void triggerBargeIn(sessionId)
      .then(() => setBargeInArmed(true))
      .catch((error: unknown) => {
        setBargeInError((error as Error).message ?? "barge-in request failed");
      });
  }, [sessionId]);

  return (
    <>
      <ColdStartBanner />

      <div className="instrument">
        {/* Zone A: Measurement Field - Oscilloscope + Waterfall side-by-side at ≥1024, stacked below */}
        <section className="instrument__zone-A">
          <div className="instrument__field">
            <div className="instrument__field-item instrument__oscilloscope">
              <h2 className="panel__title" id="panel-waveform">Oscilloscope</h2>
              <div className="waveform">
                <WaveformCanvas frame={lastSamples} />
              </div>
              <p className="panel__hint">
                20 ms PCM frames — 24 kHz, 16-bit mono, 480 samples (960 bytes). Opening a relay session
                streams a short 440 Hz probe burst; the echoed frames land here.
              </p>
            </div>

            <div className="instrument__field-item instrument__waterfall">
              <h2 className="panel__title" id="panel-waterfall">TTFA Waterfall</h2>
              <WaterfallChart hops={hops} turnCount={turnCount} />
            </div>
          </div>
          <div className="rule rule--short" style={{ borderColor: "var(--vx-grid)" }} />
        </section>

        {/* Zone B: Controls - Chaos Controls + Barge-In side-by-side at ≥768, stacked below */}
        <section className="instrument__zone-B">
          <div className="instrument__controls">
            <div className="instrument__control-item instrument__chaos">
              <h2 className="panel__title" id="panel-chaos">Chaos Controls</h2>
              <ChaosControls
                onApply={handleApply}
                liveConfig={liveChaos}
                error={chaosError}
              />
            </div>

            <div className="instrument__control-item instrument__bargein">
              <h2 className="panel__title" id="panel-bargein">Barge-In Trigger</h2>
              <BargeInTrigger onTrigger={handleBargeIn} armed={bargeInArmed} error={bargeInError} />
            </div>
          </div>
        </section>

        {/* Zone C: Status Bar - full-width slim strip, not a card */}
        <section className="instrument__zone-C">
          <div className="relay" style={{ borderTop: "1px solid var(--vx-border)" }}>
            <span className={`relay__dot relay__dot--${status}`} aria-hidden="true" />
            <span className="relay__status" data-testid="relay-status">
              status: {status}
            </span>
            <span className="relay__session">
              session:{" "}
              <span className="relay__session-id" data-testid="relay-session-id">
                {sessionId || "—"}
              </span>
            </span>
            <button
              type="button"
              className="btn"
              onClick={() => void connect()}
              disabled={status === "open" || status === "connecting"}
            >
              Connect
            </button>
            <button
              type="button"
              className="btn"
              onClick={disconnect}
              disabled={status === "idle" || status === "closed"}
            >
              Disconnect
            </button>
          </div>
        </section>
      </div>
    </>
  );
}