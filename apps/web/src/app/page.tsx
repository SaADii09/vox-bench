"use client";

import { useCallback } from "react";
import BargeInTrigger from "@/components/BargeInTrigger";
import ChaosControls from "@/components/ChaosControls";
import WaveformCanvas from "@/components/WaveformCanvas";
import WaterfallChart from "@/components/WaterfallChart";
import { useRelay } from "@/hooks/useRelay";
import type { ChaosConfig } from "@/lib/types";

const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME ?? "VoxBench";
const RELAY_URL = process.env.NEXT_PUBLIC_RELAY_URL ?? "http://localhost:8080";

export default function HomePage() {
  const { status, connect, disconnect } = useRelay();

  const handleApply = useCallback((config: ChaosConfig) => {
    console.log("voxbench: dashboard applied chaos config (stub)", config);
  }, []);

  const handleBargeIn = useCallback(() => {
    console.log("voxbench: dashboard barge-in trigger fired (stub)");
  }, []);

  return (
    <main className="shell">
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
            <WaveformCanvas />
          </div>
          <p className="panel__hint">
            20 ms PCM frames — 24 kHz, 16-bit mono, 480 samples (960 bytes). Live frames arrive when
            the relay stream is wired (Step 2).
          </p>
        </section>

        <section className="panel" aria-labelledby="panel-waterfall">
          <h2 id="panel-waterfall" className="panel__title">
            TTFA Waterfall
          </h2>
          <WaterfallChart hops={null} />
        </section>

        <section className="panel" aria-labelledby="panel-chaos">
          <h2 id="panel-chaos" className="panel__title">
            Chaos Controls
          </h2>
          <ChaosControls onApply={handleApply} />
        </section>

        <section className="panel" aria-labelledby="panel-bargein">
          <h2 id="panel-bargein" className="panel__title">
            Barge-In Trigger
          </h2>
          <BargeInTrigger onTrigger={handleBargeIn} />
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
            <button
              type="button"
              className="btn"
              onClick={connect}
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
            Opens the relay stream at {RELAY_URL}/ws/stream. Frame decoding lands in Step 2.
          </p>
        </section>
      </div>
    </main>
  );
}