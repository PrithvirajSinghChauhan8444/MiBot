import { createWebAudioContext } from '../../lib/voiceRecorder';

/** Queues raw PCM16 audio chunks for low-latency browser playback. */
export class PcmStreamPlayer {
  private audioContext: AudioContext | null = null;
  private nextPlayTime = 0;
  private sources = new Set<AudioBufferSourceNode>();

  enqueuePcm16(pcm: Int16Array, sampleRate = 24000): void {
    if (pcm.length === 0) return;
    const ctx = this.ensureContext();
    const floats = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i += 1) {
      floats[i] = (pcm[i] ?? 0) / 32768;
    }
    const buffer = ctx.createBuffer(1, pcm.length, sampleRate);
    buffer.copyToChannel(floats, 0);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    const startAt = Math.max(ctx.currentTime + 0.01, this.nextPlayTime);
    source.start(startAt);
    this.nextPlayTime = startAt + buffer.duration;
    this.sources.add(source);
    source.onended = () => {
      this.sources.delete(source);
    };
  }

  /** Estimated buffered audio left to play in milliseconds. */
  remainingMs(): number {
    if (!this.audioContext) return 0;
    return Math.max(0, (this.nextPlayTime - this.audioContext.currentTime) * 1000);
  }

  /** Creates/resumes the AudioContext during the user's toggle gesture. */
  prime(): void {
    this.ensureContext();
  }

  /** Immediately stops queued playback (used for barge-in/interruption). */


  clear(): void {
    for (const source of this.sources) {
      try {
        source.stop();
      } catch {
        // Source may already have ended.
      }
    }
    this.sources.clear();
    if (this.audioContext) {
      this.nextPlayTime = this.audioContext.currentTime;
    }
  }

  close(): void {
    this.clear();
    if (this.audioContext) {
      void this.audioContext.close().catch(() => undefined);
      this.audioContext = null;
    }
    this.nextPlayTime = 0;
  }

  private ensureContext(): AudioContext {
    if (!this.audioContext) {
      this.audioContext = createWebAudioContext();
    }
    if (this.audioContext.state === 'suspended') {
      void this.audioContext.resume().catch(() => undefined);
    }
    return this.audioContext;
  }
}
