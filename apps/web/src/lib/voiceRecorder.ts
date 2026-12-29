export interface VoiceVadConfig {
  startThreshold: number;
  silenceThreshold: number;
  silenceMs: number;
  maxMs: number;
  minSpeechMs: number;
  preRollMs: number;
}

export const DEFAULT_VOICE_VAD: VoiceVadConfig = {
  startThreshold: 0.02,
  silenceThreshold: 0.012,
  silenceMs: 900,
  maxMs: 20000,
  minSpeechMs: 300,
  preRollMs: 300,
};

export type VadEvent = 'idle' | 'speech_started' | 'speaking' | 'utterance_complete';

export interface RecordedUtterance {
  blob: Blob;
  durationMs: number;
  sampleRate: number;
}

export function computeRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSquares = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const value = samples[i] ?? 0;
    sumSquares += value * value;
  }
  return Math.sqrt(sumSquares / samples.length);
}

export function encodeWavPcm16(samples: Float32Array, sampleRate: number): Blob {
  return encodeWavChunks([samples], sampleRate);
}

export function encodeWavChunks(chunks: Float32Array[], sampleRate: number): Blob {
  const totalSamples = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const dataSize = totalSamples * 2;
  const header = new Uint8Array(44);
  const view = new DataView(header.buffer);
  header.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  view.setUint32(4, 36 + dataSize, true);
  header.set([0x57, 0x41, 0x56, 0x45], 8); // WAVE
  header.set([0x66, 0x6d, 0x74, 0x20], 12); // fmt 
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  header.set([0x64, 0x61, 0x74, 0x61], 36); // data
  view.setUint32(40, dataSize, true);

  const parts: BlobPart[] = [header];
  for (const chunk of chunks) {
    const pcm = new Int16Array(chunk.length);
    for (let i = 0; i < chunk.length; i += 1) {
      const clamped = Math.max(-1, Math.min(1, chunk[i] ?? 0));
      pcm[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    }
    parts.push(pcm.buffer);
  }
  return new Blob(parts, { type: 'audio/wav' });
}

export class VoiceActivityDetector {
  private readonly config: VoiceVadConfig;
  private speaking = false;
  private speechMs = 0;
  private silenceMs = 0;
  private totalMs = 0;

  constructor(config: Partial<VoiceVadConfig> = {}) {
    this.config = { ...DEFAULT_VOICE_VAD, ...config };
  }

  feed(rms: number, durationMs: number): VadEvent {
    if (!this.speaking) {
      if (rms >= this.config.startThreshold) {
        this.speaking = true;
        this.speechMs = durationMs;
        this.silenceMs = 0;
        this.totalMs = durationMs;
        return 'speech_started';
      }
      return 'idle';
    }

    this.totalMs += durationMs;
    if (rms >= this.config.silenceThreshold) {
      this.silenceMs = 0;
      this.speechMs += durationMs;
    } else {
      this.silenceMs += durationMs;
    }

    const silenceReached = this.silenceMs >= this.config.silenceMs;
    const maxReached = this.totalMs >= this.config.maxMs;
    if (silenceReached || maxReached) {
      if (this.speechMs >= this.config.minSpeechMs) {
        return 'utterance_complete';
      }
      this.reset();
      return 'idle';
    }
    return 'speaking';
  }

  reset(): void {
    this.speaking = false;
    this.speechMs = 0;
    this.silenceMs = 0;
    this.totalMs = 0;
  }
}

type AudioContextConstructor = new (options?: AudioContextOptions) => AudioContext;

function resolveAudioContextConstructor(): AudioContextConstructor {
  const legacyWindow = window as unknown as { webkitAudioContext?: AudioContextConstructor };
  const ctor = window.AudioContext ?? legacyWindow.webkitAudioContext;
  if (!ctor) {
    throw new Error('Web Audio is not supported in this browser.');
  }
  return ctor;
}

export function createWebAudioContext(): AudioContext {
  const AudioContextCtor = resolveAudioContextConstructor();
  return new AudioContextCtor();
}

export function resampleFloat32ToPcm16(
  samples: Float32Array,
  inputRate: number,
  outputRate = 16000
): Int16Array {
  if (samples.length === 0 || inputRate <= 0) return new Int16Array(0);
  if (Math.abs(inputRate - outputRate) < 1) {
    return float32ToPcm16(samples);
  }
  const ratio = inputRate / outputRate;
  const outLength = Math.max(1, Math.floor(samples.length / ratio));
  const out = new Int16Array(outLength);
  for (let i = 0; i < outLength; i += 1) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = samples[idx] ?? 0;
    const s1 = samples[idx + 1] ?? s0;
    out[i] = floatToPcm16(s0 + (s1 - s0) * frac);
  }
  return out;
}

function float32ToPcm16(samples: Float32Array): Int16Array {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    out[i] = floatToPcm16(samples[i] ?? 0);
  }
  return out;
}

function floatToPcm16(value: number): number {
  const clamped = Math.max(-1, Math.min(1, value));
  return clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
}

export class PcmRecorder {
  private audioContext: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private silentGain: GainNode | null = null;
  private chunks: Float32Array[] = [];
  private sampleRate = 0;
  private onChunk?: (samples: Float32Array, rms: number) => void;

  async start(onChunk?: (samples: Float32Array, rms: number) => void): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone capture is not supported in this browser.');
    }
    this.onChunk = onChunk;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    const audioContext = createWebAudioContext();
    try {
      await audioContext.resume();
      const source = audioContext.createMediaStreamSource(stream);
      const processor = audioContext.createScriptProcessor(2048, 1, 1);
      const silentGain = audioContext.createGain();
      silentGain.gain.value = 0;

      processor.onaudioprocess = (event) => {
        if (this.processor !== processor) return;
        const input = event.inputBuffer.getChannelData(0);
        const samples = new Float32Array(input.length);
        samples.set(input);
        this.chunks.push(samples);
        this.onChunk?.(samples, computeRms(samples));
      };

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(audioContext.destination);

      this.audioContext = audioContext;
      this.stream = stream;
      this.source = source;
      this.processor = processor;
      this.silentGain = silentGain;
      this.sampleRate = audioContext.sampleRate;
      this.chunks = [];
    } catch (err) {
      stream.getTracks().forEach((track) => track.stop());
      void audioContext.close().catch(() => undefined);
      throw err;
    }
  }

  getSampleRate(): number {
    return this.sampleRate || 48000;
  }

  getDurationMs(): number {
    const totalSamples = this.chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    return this.sampleRate > 0 ? (totalSamples / this.sampleRate) * 1000 : 0;
  }

  stop(): Blob | null {
    const chunks = this.chunks;
    const sampleRate = this.getSampleRate();
    this.teardown();
    if (chunks.length === 0) return null;
    return encodeWavChunks(chunks, sampleRate);
  }

  cancel(): void {
    this.chunks = [];
    this.teardown();
  }

  private teardown(): void {
    if (this.processor) {
      this.processor.onaudioprocess = null;
      try {
        this.processor.disconnect();
      } catch {
        // Node may already be disconnected during rapid stop/start transitions.
      }
    }
    try {
      this.source?.disconnect();
      this.silentGain?.disconnect();
    } catch {
      // Ignore duplicate disconnect cleanup errors.
    }
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
    }
    if (this.audioContext) {
      void this.audioContext.close().catch(() => undefined);
    }
    this.processor = null;
    this.source = null;
    this.silentGain = null;
    this.stream = null;
    this.audioContext = null;
    this.onChunk = undefined;
    this.chunks = [];
  }
}

export interface RecordUtteranceOptions {
  vad?: Partial<VoiceVadConfig>;
  signal?: AbortSignal;
  onSpeechStart?: () => void;
  onLevel?: (rms: number) => void;
}

export async function recordUtterance(
  options: RecordUtteranceOptions = {}
): Promise<RecordedUtterance | null> {
  if (options.signal?.aborted) return null;
  const config: VoiceVadConfig = { ...DEFAULT_VOICE_VAD, ...options.vad };
  const recorder = new PcmRecorder();
  const detector = new VoiceActivityDetector(config);

  let resolveDone!: (value: RecordedUtterance | null) => void;
  const done = new Promise<RecordedUtterance | null>((resolve) => {
    resolveDone = resolve;
  });

  let finished = false;
  let speechStarted = false;
  let utterance: Float32Array[] = [];
  let preRoll: Array<{ samples: Float32Array; durationMs: number }> = [];
  let preRollMs = 0;

  const finish = (result: RecordedUtterance | null) => {
    if (finished) return;
    finished = true;
    options.signal?.removeEventListener('abort', onAbort);
    recorder.cancel();
    resolveDone(result);
  };

  const onAbort = () => finish(null);
  options.signal?.addEventListener('abort', onAbort, { once: true });

  const handleChunk = (samples: Float32Array, rms: number) => {
    if (finished) return;
    options.onLevel?.(rms);
    const sampleRate = recorder.getSampleRate();
    const durationMs = (samples.length / sampleRate) * 1000;
    const event = detector.feed(rms, durationMs);

    if (!speechStarted) {
      if (event === 'speech_started') {
        speechStarted = true;
        utterance = [...preRoll.map((item) => item.samples), samples];
        options.onSpeechStart?.();
      } else {
        preRoll.push({ samples, durationMs });
        preRollMs += durationMs;
        while (preRollMs > config.preRollMs && preRoll.length > 0) {
          const removed = preRoll.shift();
          if (removed) preRollMs -= removed.durationMs;
        }
      }
      return;
    }

    utterance.push(samples);
    if (event === 'utterance_complete') {
      const chunks = utterance;
      const totalSamples = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
      speechStarted = false;
      utterance = [];
      preRoll = [];
      preRollMs = 0;
      detector.reset();
      finish({
        blob: encodeWavChunks(chunks, sampleRate),
        durationMs: (totalSamples / sampleRate) * 1000,
        sampleRate,
      });
      return;
    }
    if (event === 'idle') {
      speechStarted = false;
      utterance = [];
    }
  };

  try {
    await recorder.start(handleChunk);
  } catch (err) {
    options.signal?.removeEventListener('abort', onAbort);
    throw err;
  }
  if (finished || options.signal?.aborted) {
    finish(null);
    return null;
  }
  return done;
}

export interface LivePcmMicOptions {
  chunkSamples?: number;
  targetSampleRate?: number;
}

/** Continuous microphone capture streamed as 16 kHz mono 16-bit PCM chunks. */
export class LivePcmMic {
  private audioContext: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private silentGain: GainNode | null = null;
  private pending: Int16Array[] = [];
  private pendingSamples = 0;
  private readonly chunkSamples: number;
  private readonly targetSampleRate: number;

  constructor(options: LivePcmMicOptions = {}) {
    this.chunkSamples = options.chunkSamples ?? 640; // 40ms at 16kHz for lower latency
    this.targetSampleRate = options.targetSampleRate ?? 16000;
  }

  async start(onPcm: (pcm: Int16Array, rms: number) => void): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone capture is not supported in this browser.');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    const audioContext = createWebAudioContext();
    try {
      await audioContext.resume();
      const source = audioContext.createMediaStreamSource(stream);
      const processor = audioContext.createScriptProcessor(2048, 1, 1);
      const silentGain = audioContext.createGain();
      silentGain.gain.value = 0;

      processor.onaudioprocess = (event) => {
        if (this.processor !== processor) return;
        const input = event.inputBuffer.getChannelData(0);
        const copy = new Float32Array(input.length);
        copy.set(input);
        const rms = computeRms(copy);
        const pcm = resampleFloat32ToPcm16(
          copy,
          audioContext.sampleRate,
          this.targetSampleRate
        );
        if (pcm.length === 0) return;
        this.pending.push(pcm);
        this.pendingSamples += pcm.length;
        if (this.pendingSamples < this.chunkSamples) return;
        const merged = new Int16Array(this.pendingSamples);
        let offset = 0;
        for (const chunk of this.pending) {
          merged.set(chunk, offset);
          offset += chunk.length;
        }
        this.pending = [];
        this.pendingSamples = 0;
        onPcm(merged, rms);
      };

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(audioContext.destination);

      this.audioContext = audioContext;
      this.stream = stream;
      this.source = source;
      this.processor = processor;
      this.silentGain = silentGain;
    } catch (err) {
      stream.getTracks().forEach((track) => track.stop());
      void audioContext.close().catch(() => undefined);
      throw err;
    }
  }

  stop(): void {
    if (this.processor) {
      this.processor.onaudioprocess = null;
      try {
        this.processor.disconnect();
      } catch {
        // Ignore duplicate disconnect cleanup errors.
      }
    }
    try {
      this.source?.disconnect();
      this.silentGain?.disconnect();
    } catch {
      // Ignore duplicate disconnect cleanup errors.
    }
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
    }
    if (this.audioContext) {
      void this.audioContext.close().catch(() => undefined);
    }
    this.processor = null;
    this.source = null;
    this.silentGain = null;
    this.stream = null;
    this.audioContext = null;
    this.pending = [];
    this.pendingSamples = 0;
  }
}
