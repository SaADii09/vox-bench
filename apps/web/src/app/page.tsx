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

const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME ?? "VoxBench";
const RELAY_URL = process.env.NEXT_PUBLIC_RELAY_URL ?? "http://localhost:8080";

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
    <main className="shell">
      <ColdStartBanner />
      <header className="masthead">
        <p className="masthead__eyebrow">Rust relay · Python VAD/STT/LLM/TTS · Next.js bench</p>
        <h1 className="masthead__title">{APP_NAME} — TTFA Waterfall & Chaos Bench</h1>
        <p className="masthead__sub">
          Oscilloscope + per-hop Time-To-First-Audio breakdown, deterministic packet-loss/jitter
          injection, and a barge-in test trigger. All per-hop figures shown here are either live
          measurements or explicitly labelled reference targets — this UI never fabricates numbers.
        </p>
      </header>

      <div className="grid">
        <section className="panel" aria-labelledby="panel-waveform">
          <h2 id="panel-waveform" className="panel__title">
            Oscilloscope
          </h2>
          <div className="waveform">
            <WaveformCanvas frame={lastSamples} />
          </div>
          <p className="panel__hint">
            20 ms PCM frames — 24 kHz, 16-bit mono, 480 samples (960 bytes). Opening a relay session
            streams a short 440 Hz probe burst; the echoed frames land here.
          </p>
        </section>

        <section className="panel" aria-labelledby="panel-waterfall">
          <h2 id="panel-waterfall" className="panel__title">
            TTFA Waterfall
          </h2>
          <WaterfallChart hops={hops} turnCount={turnCount} />
        </section>

        <section className="panel" aria-labelledby="panel-chaos">
          <h2 id="panel-chaos" className="panel__title">
            Chaos Controls
          </h2>
          <ChaosControls
            onApply={handleApply}
            liveConfig={liveChaos}
            error={chaosError}
          />
        </section>

        <section className="panel" aria-labelledby="panel-bargein">
          <h2 id="panel-bargein" className="panel__title">
            Barge-In Trigger
          </h2>
          <BargeInTrigger onTrigger={handleBargeIn} armed={bargeInArmed} error={bargeInError} />
        </section>

        <section className="panel panel--wide" aria-labelledby="panel-relay">
          <h2 id="panel-relay" className="panel__title">
            Relay Session
          </h2>
          <div className="relay">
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
          <p className="panel__hint">
            Opens the relay stream at {RELAY_URL}/ws/stream for the session above: binary PCM frames
            in, echoed frames plus JSON hop timestamps out.
          </p>
        </section>
      </div>
    </main>
  );
}