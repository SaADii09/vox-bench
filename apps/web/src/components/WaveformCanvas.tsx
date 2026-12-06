"use client";

import { useEffect, useRef } from "react";

const HEIGHT = 200;

/**
 * Build a canvas-usable `rgba(...)` string from a hex token and an alpha value.
 * A token that does not parse as hex is returned unchanged — canvases also
 * accept `rgba()`/color-mix inputs directly.
 */
function withAlpha(token: string, alpha: number): string {
  const hex = token.trim().replace(/^#/, "");
  const full =
    hex.length === 3
      ? hex
          .split("")
          .map((c) => c + c)
          .join("")
      : hex;
  if (full.length !== 6 || !/^[0-9a-fA-F]{6}$/.test(full)) return token;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export interface WaveformCanvasProps {
  /**
   * Latest 20 ms PCM frame echoed back by the relay (480 float samples in
   * [-1, 1]), or null before the first one. Nothing is synthesized: with no
   * live frame the canvas keeps its explicit "no signal" state so it can never
   * be mistaken for a measurement.
   */
  frame?: Float32Array | null;
}

/**
 * Oscilloscope. With no live frame it renders a dimmed zero-signal baseline
 * and an explicit "no live audio" caption — no synthetic waveform is drawn.
 * Once the relay echoes a frame, that frame's samples are drawn so the panel
 * shows what actually came back over the wire.
 */
export default function WaveformCanvas({ frame = null }: WaveformCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Resolve token values from the document root once per effect tick.
    const style = window.getComputedStyle(document.documentElement);
    const accent = style.getPropertyValue("--vx-accent").trim();
    const grid = style.getPropertyValue("--vx-grid").trim();
    const faint = style.getPropertyValue("--vx-faint").trim();
    const text = style.getPropertyValue("--vx-text").trim();
    // The hint's dimmed ink: the text token with alpha applied, so a palette
    // change carries the label with it.
    const textDim = withAlpha(text, 0.75);
    // Canvas font shorthands do NOT resolve CSS custom properties — read the
    // family next/font installed on the root and build a real family string.
    const mono =
      style.getPropertyValue("--font-mono").trim() ||
      'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

    const draw = (): void => {
      const dpr = window.devicePixelRatio || 1;
      const cssWidth = canvas.clientWidth || 1;
      const pixelWidth = Math.max(1, Math.floor(cssWidth * dpr));
      const pixelHeight = Math.max(1, Math.floor(HEIGHT * dpr));
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      const { width, height } = canvas;
      const mid = Math.floor(height / 2);

      ctx.clearRect(0, 0, width, height);

      // Oscilloscope hairline grid using token value.
      ctx.strokeStyle = grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 1; i < 8; i += 1) {
        const x = Math.floor((width * i) / 8);
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      ctx.stroke();

      if (frame && frame.length > 0) {
        // Zero-signal baseline first, then the echoed samples on top.
        ctx.strokeStyle = accent;
        ctx.lineWidth = Math.max(1, Math.floor(dpr));
        ctx.beginPath();
        ctx.moveTo(0, mid);
        ctx.lineTo(width, mid);
        ctx.stroke();

        ctx.strokeStyle = accent;
        ctx.lineWidth = Math.max(1, Math.floor(dpr));
        ctx.beginPath();
        const amplitude = Math.floor(HEIGHT * dpr * 0.4);
        for (let i = 0; i < frame.length; i += 1) {
          const x = Math.floor((width * i) / (frame.length - 1));
          const y = mid - Math.round(frame[i] * amplitude);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        return;
      }

      // Zero-signal baseline.
      ctx.strokeStyle = faint;
      ctx.lineWidth = Math.max(1, Math.floor(dpr));
      ctx.beginPath();
      ctx.moveTo(0, mid);
      ctx.lineTo(width, mid);
      ctx.stroke();

      // Centered hint text.
      ctx.fillStyle = textDim;
      ctx.font = `${Math.max(10, Math.floor(13 * dpr))}px ${mono}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("no live audio — awaiting relay frames", width / 2, mid - 16 * dpr);
    };

    draw();

    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = requestAnimationFrame(draw);
    });
    observer.observe(canvas);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frameRef.current);
    };
  }, [frame]);

  return (
    <canvas
      ref={canvasRef}
      className="waveform__canvas"
      data-testid="waveform-canvas"
      role="img"
      aria-label={
        frame
          ? "Oscilloscope: latest 20 ms PCM frame echoed back by the relay"
          : "Oscilloscope: no live audio, awaiting relay frames"
      }
      style={{ height: `${HEIGHT}px` }}
    />
  );
}