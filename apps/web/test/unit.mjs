// Unit tests for VoxBench Step 6 PCM, hops, and band utilities.
// Zero-dep, pure Node runner: `node test/unit.mjs` (also `npm run test:unit`).
// Must exit 0 and print: "All unit tests passed."
//
// The functions under test are inlined below as faithful JS copies of the
// TypeScript sources (src/lib/pcm.ts, src/lib/hops.ts). Plain `node` cannot
// import .ts modules, so this runner stays build-free by design (Step 6 plan
// §1, "Test strategy"). Keep the copies in sync with the TS originals.

// ----- src/lib/pcm.ts (copies) -----

const AUDIO_FRAME_SAMPLES = 480;
const AUDIO_FRAME_BYTES = 960;

function decodeInt16Frame(frame) {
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

function computeRms(samples) {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    sum += s * s;
  }
  return Math.sqrt(sum / samples.length);
}

function clamp(value, lo, hi) {
  if (value < lo) return lo;
  if (value > hi) return hi;
  return value;
}

function renderSineFrame(freqHz, amplitude = 0.5, sampleRateHz = 24000) {
  const bytes = new Uint8Array(AUDIO_FRAME_BYTES);
  const view = new DataView(bytes.buffer);
  const gain = Math.round(clamp(amplitude, 0, 1) * 32767);
  for (let i = 0; i < AUDIO_FRAME_SAMPLES; i++) {
    const sample = Math.round(Math.sin((2 * Math.PI * freqHz * i) / sampleRateHz) * gain);
    view.setInt16(i * 2, clamp(sample, -32768, 32767), true);
  }
  return bytes;
}

// ----- src/lib/hops.ts (copies) -----

const BAND_REFERENCES = {
  humanGapMs: 200,
  goldMs: 300,
  optimizedRange: [400, 600],
  traditionalRange: [1300, 1600],
};

function nsToMs(ns) {
  return ns / 1_000_000;
}

function deriveHopDurations(hops) {
  if (!hops) {
    return {
      ingest_ms: 0,
      vad_ms: null,
      stt_ms: null,
      llm_ms: null,
      tts_ms: null,
      total_ms: null,
    };
  }
  const ingestMs = 0; // origin stamp
  const vadEnd = hops.vad_end_ns;
  const firstToken = hops.first_token_ns;
  const firstAudio = hops.first_audio_ns;

  const vadMs = vadEnd > 0 ? nsToMs(vadEnd - hops.ingest_ns) : null;
  const sttMs = null; // not separately stamped by the relay yet
  const llmMs =
    firstToken > 0 && vadEnd > 0 ? nsToMs(firstToken - vadEnd) : null;
  const ttsMs =
    firstAudio > 0 && firstToken > 0 ? nsToMs(firstAudio - firstToken) : null;
  const totalMs = firstAudio > 0 ? nsToMs(firstAudio - hops.ingest_ns) : null;

  return {
    ingest_ms: ingestMs,
    vad_ms: vadMs,
    stt_ms: sttMs,
    llm_ms: llmMs,
    tts_ms: ttsMs,
    total_ms: totalMs,
  };
}

function classifyBand(ms) {
  if (ms === null || !Number.isFinite(ms)) return "unknown";

  const { humanGapMs, goldMs, optimizedRange, traditionalRange } = BAND_REFERENCES;

  if (ms < humanGapMs) return "gold";
  if (ms < goldMs) return "human-gap";
  if (ms >= optimizedRange[0] && ms <= optimizedRange[1]) return "optimized";
  if (ms >= traditionalRange[0] && ms <= traditionalRange[1]) return "traditional";
  return "unknown";
}

// ----- tests -----

function testDecodeInt16Frame() {
  // 960-byte frame of silence (all zeros) -> 480 samples of 0.0
  const silence = new Uint8Array(960);
  const samples = decodeInt16Frame(silence);
  if (samples.length !== 480) {
    throw new Error(`Expected 480 samples, got ${samples.length}`);
  }
  for (let i = 0; i < 480; i++) {
    if (samples[i] !== 0) {
      throw new Error(`Silence sample ${i} should be 0, got ${samples[i]}`);
    }
  }

  // 960-byte frame of 0x0001 (little-endian) -> sample = 1/32768
  const oneBuf = new Uint8Array([1, 0, ...new Uint8Array(958).fill(0)]);
  const samplesOne = decodeInt16Frame(oneBuf);
  if (Math.abs(samplesOne[0] - 1 / 32768) > 1e-6) {
    throw new Error(`Expected 1/32768, got ${samplesOne[0]}`);
  }

  // 960-byte frame of 0xFFFF (int16 -1) -> sample = -1/32768
  const negOneBuf = new Uint8Array([255, 255, ...new Uint8Array(958).fill(0)]);
  const samplesNeg = decodeInt16Frame(negOneBuf);
  if (Math.abs(samplesNeg[0] - -1 / 32768) > 1e-6) {
    throw new Error(`Expected -1/32768, got ${samplesNeg[0]}`);
  }

  // out-of-bounds length
  try {
    decodeInt16Frame(new Uint8Array(100));
    throw new Error("Should have thrown on wrong length");
  } catch (e) {
    if (!e.message.includes("expected 960 bytes")) {
      throw e;
    }
  }
}

function testComputeRms() {
  // Zero samples -> rms = 0
  const zeros = new Float32Array(480);
  if (computeRms(zeros) !== 0) {
    throw new Error("computeRms(zero) should be 0");
  }

  // Sine wave amplitude 1.0 -> rms ~ 0.7071
  const sine = new Float32Array(480);
  for (let i = 0; i < 480; i++) {
    sine[i] = Math.sin((i / 480) * 2 * Math.PI);
  }
  const rms = computeRms(sine);
  if (Math.abs(rms - Math.sqrt(0.5)) > 0.01) {
    throw new Error(`Sine RMS should be ~0.7071, got ${rms}`);
  }
  if (rms < 0 || rms > 1) {
    throw new Error(`computeRms should return [0,1], got ${rms}`);
  }
}

function testDeriveHopDurations() {
  // Null hops
  const result1 = deriveHopDurations(null);
  if (result1.total_ms !== null) {
    throw new Error("null hops should give total_ms=null");
  }

  // Partial hops (some stamps = 0)
  const hopsPartial = {
    ingest_ns: 1_000_000_000,
    vad_end_ns: 0, // VAD end missing
    first_token_ns: 0,
    first_audio_ns: 0,
  };
  const result2 = deriveHopDurations(hopsPartial);
  if (result2.vad_ms !== null) {
    throw new Error("partial VAD end (0) should give vad_ms=null");
  }

  // Full hops
  const hopsFull = {
    ingest_ns: 1_000_000_000,
    vad_end_ns: 1_200_000_000, // 200 ms VAD
    first_token_ns: 1_500_000_000, // 300 ms after VAD = LLM first token
    first_audio_ns: 1_800_000_000, // 300 ms after LLM = TTS first audio
  };
  const result3 = deriveHopDurations(hopsFull);
  if (result3.total_ms === null) {
    throw new Error("full hops should give total_ms");
  }
  if (result3.total_ms !== 800) {
    throw new Error(`Expected total 800 ms, got ${result3.total_ms}`);
  }
  if (result3.vad_ms !== 200) {
    throw new Error(`Expected vad 200 ms, got ${result3.vad_ms}`);
  }
  if (result3.llm_ms !== 300) {
    throw new Error(`Expected llm 300 ms, got ${result3.llm_ms}`);
  }
}

function testRenderSineFrame() {
  // 960 bytes: the exact frame size the relay's /ws/stream accepts.
  const frame = renderSineFrame(440);
  if (frame.length !== 960) {
    throw new Error(`renderSineFrame should return 960 bytes, got ${frame.length}`);
  }
  const samples = decodeInt16Frame(frame);
  if (samples.length !== 480) {
    throw new Error(`Expected 480 samples, got ${samples.length}`);
  }
  // All samples inside [-1, 1] and the frame is not silent.
  for (let i = 0; i < samples.length; i++) {
    if (samples[i] < -1 || samples[i] > 1) {
      throw new Error(`Sample ${i} out of range: ${samples[i]}`);
    }
  }
  const rms = computeRms(samples);
  if (rms <= 0 || rms > 0.5) {
    throw new Error(`Sine RMS should be positive and bounded, got ${rms}`);
  }
  // Deterministic: the same tone renders byte-identical frames.
  const again = renderSineFrame(440);
  if (!frame.every((byte, i) => byte === again[i])) {
    throw new Error("renderSineFrame should be deterministic");
  }
}

function testClassifyBand() {
  // < 200 ms -> gold
  if (classifyBand(0) !== "gold") throw new Error("0 ms should be gold");
  if (classifyBand(100) !== "gold") throw new Error("100 ms should be gold");
  if (classifyBand(199) !== "gold") throw new Error("199 ms should be gold");
  // 200-299 ms -> human-gap
  if (classifyBand(200) !== "human-gap") throw new Error("200 ms should be human-gap");
  if (classifyBand(250) !== "human-gap") throw new Error("250 ms should be human-gap");
  if (classifyBand(299) !== "human-gap") throw new Error("299 ms should be human-gap");
  // 300-399 ms -> unknown (gap in reference bands)
  if (classifyBand(300) !== "unknown") throw new Error("300 ms should be unknown");
  if (classifyBand(399) !== "unknown") throw new Error("399 ms should be unknown");
  // 400-600 ms -> optimized
  if (classifyBand(400) !== "optimized") throw new Error("400 ms should be optimized");
  if (classifyBand(500) !== "optimized") throw new Error("500 ms should be optimized");
  if (classifyBand(599) !== "optimized") throw new Error("599 ms should be optimized");
  // 1300-1600 ms -> traditional
  if (classifyBand(1300) !== "traditional") throw new Error("1300 ms should be traditional");
  if (classifyBand(1500) !== "traditional") throw new Error("1500 ms should be traditional");
  if (classifyBand(1600) !== "traditional") throw new Error("1600 ms should be traditional");
  // Outside all bands -> unknown
  if (classifyBand(2000) !== "unknown") throw new Error("2000 ms should be unknown");
  if (classifyBand(null) !== "unknown") throw new Error("null should be unknown");
  if (classifyBand(undefined) !== "unknown") throw new Error("undefined should be unknown");
}

// ----- run all -----

function main() {
  testDecodeInt16Frame();
  testComputeRms();
  testRenderSineFrame();
  testDeriveHopDurations();
  testClassifyBand();
  console.log("All unit tests passed.");
}

// Exit code 0 on success
main();
process.exit(0);