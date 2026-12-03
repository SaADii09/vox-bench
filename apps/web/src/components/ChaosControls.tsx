"use client";

import { useState } from "react";
import { DEFAULT_CHAOS_SEED, type ChaosConfig } from "@/lib/types";

const PACKET_LOSS_MAX = 15;
const JITTER_MAX_MS = 500;
const SEED_HEX = `0x${DEFAULT_CHAOS_SEED.toString(16)}`;

interface ChaosControlsProps {
  /** Called with the new config when Apply is pressed (stub: logs only). */
  onApply?: (config: ChaosConfig) => void;
}

/**
 * Deterministic chaos-injection controls: packet loss (0-15%), jitter
 * (0-500 ms), and the barge-in kill switch. Apply is a stub that logs the
 * config; Step 2 POSTs it to the relay's /v1/chaos endpoint.
 */
export default function ChaosControls({ onApply }: ChaosControlsProps) {
  const [packetLossPct, setPacketLossPct] = useState(0);
  const [jitterMs, setJitterMs] = useState(0);
  const [bargeInEnabled, setBargeInEnabled] = useState(true);
  const [applied, setApplied] = useState<ChaosConfig | null>(null);

  const handleApply = (): void => {
    const config: ChaosConfig = {
      jitter_ms: jitterMs,
      packet_loss_pct: packetLossPct,
      barge_in_enabled: bargeInEnabled,
      seed: DEFAULT_CHAOS_SEED,
    };
    setApplied(config);
    console.log("voxbench: apply chaos config (stub, step 2 wires /v1/chaos)", config);
    onApply?.(config);
  };

  return (
    <form
      className="chaos"
      onSubmit={(event) => {
        event.preventDefault();
        handleApply();
      }}
    >
      <fieldset className="chaos__set">
        <legend className="chaos__legend">
          Seeded injector — same seed {SEED_HEX} ⇒ reproducible runs
        </legend>

        <div className="chaos__control">
          <label htmlFor="chaos-packet-loss">Packet loss</label>
          <input
            id="chaos-packet-loss"
            type="range"
            min={0}
            max={PACKET_LOSS_MAX}
            step={1}
            value={packetLossPct}
            onChange={(event) => setPacketLossPct(Number(event.target.value))}
          />
          <output htmlFor="chaos-packet-loss" className="chaos__value">
            {packetLossPct}%
          </output>
        </div>

        <div className="chaos__control">
          <label htmlFor="chaos-jitter">Jitter</label>
          <input
            id="chaos-jitter"
            type="range"
            min={0}
            max={JITTER_MAX_MS}
            step={10}
            value={jitterMs}
            onChange={(event) => setJitterMs(Number(event.target.value))}
          />
          <output htmlFor="chaos-jitter" className="chaos__value">
            {jitterMs} ms
          </output>
        </div>

        <div className="chaos__control chaos__control--check">
          <input
            id="chaos-barge-in"
            type="checkbox"
            checked={bargeInEnabled}
            onChange={(event) => setBargeInEnabled(event.target.checked)}
          />
          <label htmlFor="chaos-barge-in">Barge-in kill injection enabled</label>
        </div>

        <div className="chaos__actions">
          <button type="submit" className="btn btn--primary">
            Apply to session
          </button>
          <output className="chaos__applied">
            {applied
              ? `Applied: ${applied.packet_loss_pct}% loss · ${applied.jitter_ms} ms jitter · barge-in ${applied.barge_in_enabled ? "on" : "off"} · seed ${SEED_HEX}`
              : "Not applied yet — sliders are local until Apply."}
          </output>
        </div>
      </fieldset>
    </form>
  );
}