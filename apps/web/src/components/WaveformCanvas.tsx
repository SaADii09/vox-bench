"use client";

import { useEffect, useRef } from "react";

const HEIGHT = 200;

/**
 * Oscilloscope placeholder. Step 2 feeds decoded PCM frames here; until then
 * this renders a dimmed zero-signal baseline and an explicit "no signal"
 * caption — no synthetic waveform is drawn, so nothing here can be mistaken
 * for a measurement.
 */
export default function WaveformCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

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

      // Faint grid so the panel does not look like a dead element.
      ctx.strokeStyle = "rgba(139, 152, 169, 0.18)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 1; i < 8; i += 1) {
        const x = Math.floor((width * i) / 8);
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      ctx.stroke();

      // Zero-signal baseline.
      ctx.strokeStyle = "rgba(76, 194, 255, 0.55)";
      ctx.lineWidth = Math.max(1, Math.floor(dpr));
      ctx.beginPath();
      ctx.moveTo(0, mid);
      ctx.lineTo(width, mid);
      ctx.stroke();

      // Centered hint text.
      ctx.fillStyle = "rgba(230, 237, 243, 0.75)";
      ctx.font = `${Math.max(10, Math.floor(13 * dpr))}px ui-monospace, Menlo, Consolas, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("no live audio — awaiting relay frames (Step 2)", width / 2, mid - 16 * dpr);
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
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="waveform__canvas"
      data-testid="waveform-canvas"
      role="img"
      aria-label="Oscilloscope placeholder: no live audio, awaiting relay frames"
      style={{ height: `${HEIGHT}px` }}
    />
  );
}