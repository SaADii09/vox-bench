/**
 * PCM decode & RMS utilities for VoxBench Step 2+.
 *
 * - decodeInt16Frame: 960-byte Uint8Array → 480 Float32 samples in [-1, 1]
 *   (little-endian, 16-bit PCM at 24 kHz mono, 20 ms frame).
 * - computeRms: root-mean-square of float32 samples, result in [0, 1].
 */

export const AUDIO_FRAME_SAMPLES = 480;
export const AUDIO_FRAME_BYTES = 960;

/** Decode a 960-byte little-endian PCM16 frame into 480 Float32 samples in [-1,1]. */
export function decodeInt16Frame(frame: Uint8Array): Float32Array {
  if (frame.length !== AUDIO_FRAME_BYTES) {
    throw new Error(
      `decodeInt16Frame: expected ${AUDIO_FRAME_BYTES} bytes, got ${frame.length}`,
    );
  }
  const samples = new Float32Array(AUDIO_FRAME_SAMPLES);
  const dv = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
  for (let i = 0; i < AUDIO_FRAME_SAMPLES; i++) {
    const short = dv.getInt16(i * 2, true); // little-endian
    samples[i] = short / 32768; // normalize to [-1, 1]
  }
  return samples;
}

/** Compute root-mean-square of float32 PCM samples in [0, 1]. */
export function computeRms(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    sum += s * s;
  }
  return Math.sqrt(sum / samples.length);
}

/** Clamp a number to [lo, hi]. */
export function clamp(value: number, lo: number, hi: number): number {
  if (value < lo) return lo;
  if (value > hi) return hi;
  return value;
}

/**
 * Render one deterministic 20 ms audit frame of a `freqHz` sine as the
 * 960-byte little-endian PCM16 payload the relay's `/ws/stream` expects.
 *
 * The relay echoes whatever it ingests, so the tone doubles as a probe: the
 * oscilloscope shows the frame coming back and the hop metadata that travels
 * with it is what the TTFA waterfall measures.
 */
export function renderSineFrame(
  freqHz: number,
  amplitude = 0.5,
  sampleRateHz = 24_000,
): Uint8Array {
  const bytes = new Uint8Array(AUDIO_FRAME_BYTES);
  const view = new DataView(bytes.buffer);
  const gain = Math.round(clamp(amplitude, 0, 1) * 32767);
  for (let i = 0; i < AUDIO_FRAME_SAMPLES; i += 1) {
    const sample = Math.round(
      (Math.sin((2 * Math.PI * freqHz * i) / sampleRateHz) * gain),
    );
    view.setInt16(i * 2, clamp(sample, -32768, 32767), true);
  }
  return bytes;
}