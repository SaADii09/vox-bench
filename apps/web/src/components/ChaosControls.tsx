"use client";

import { useState } from "react";
import type { ChaosResponse } from "@/lib/api";
import {
  DEFAULT_CHAOS_SEED,
  PANEL_JITTER_MAX_MS,
  PANEL_PACKET_LOSS_MAX,
  type ChaosConfig,
} from "@/lib/types";

const SEED_HEX = `0x${DEFAULT_CHAOS_SEED.toString(16)}`;

export const PACKET_LOSS_MAX = PANEL_PACKET_LOSS_MAX;
export const JITTER_MAX_MS = PANEL_JITTER_MAX_MS;

interface ChaosControlsProps {
  /** Called with the new config when Apply is pressed (PATCHes /v1/chaos). */
  onApply?: (config: ChaosConfig) => void;
  /** Live config as stored by the relay, or null before the first read. */
  liveConfig?: ChaosResponse | null;
  /** Error text to surface (relay rejection, or an out-of-panel-range value). */
  error?: string | null;
}

/**
 * Deterministic chaos-injection controls: packet loss (0-15%), jitter
 * (0-500 ms), and the barge-in kill switch. Apply pushes the full config to
 * the relay's `PATCH /v1/chaos`, which validates it (400 leaves the live
 * config untouched) and propagates it to every open session. The panel also
 * mirrors the relay's stored config, so a value another client pushed — or a
 * relay rejection — is surfaced here instead of silently diverging.
 */
export default function ChaosControls({ onApply, liveConfig, error }: ChaosControlsProps) {
  const [packetLossPct, setPacketLossPct] = useState(0);
  const [jitterMs, setJitterMs] = useState(0);
  const [bargeInEnabled, setBargeInEnabled] = useState(true);

  const handleApply = (): void => {
    const config: ChaosConfig = {
      jitter_ms: jitterMs,
      packet_loss_pct: packetLossPct,
      barge_in_enabled: bargeInEnabled,
      seed: DEFAULT_CHAOS_SEED,
    };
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
          <output className="chaos__applied" data-testid="chaos-live">
            {liveConfig
              ? `Relay live: ${liveConfig.packet_loss_pct}% loss · ${liveConfig.jitter_ms} ms jitter · barge-in ${liveConfig.barge_in_enabled ? "on" : "off"} · seed 0x${liveConfig.seed.toString(16)}`
              : "Relay config not read yet — Apply to push one."}
          </output>
        </div>

        {error && (
          <p className="chaos__error" role="alert" data-testid="chaos-error">
            {error}
          </p>
        )}
      </fieldset>
    </form>
  );
}