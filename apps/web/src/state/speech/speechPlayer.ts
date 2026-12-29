export type SpeechPlaybackState = 'idle' | 'speaking';

type PlaybackListener = (playing: boolean) => void;

export class SpeechPlaybackController {
  private audio: HTMLAudioElement | null = null;
  private objectUrl: string | null = null;
  private finishCurrent: (() => void) | null = null;
  private listeners = new Set<PlaybackListener>();

  subscribe(listener: PlaybackListener): () => void {
    this.listeners.add(listener);
    listener(this.isSpeaking());
    return () => {
      this.listeners.delete(listener);
    };
  }

  isSpeaking(): boolean {
    return this.audio !== null;
  }

  async play(blob: Blob): Promise<void> {
    this.stop();
    const objectUrl = URL.createObjectURL(blob);
    const audio = new Audio(objectUrl);
    this.audio = audio;
    this.objectUrl = objectUrl;
    this.notify(true);

    const ended = new Promise<void>((resolve) => {
      const finish = () => {
        if (this.audio !== audio) {
          resolve();
          return;
        }
        audio.onended = null;
        audio.onerror = null;
        this.finishCurrent = null;
        this.audio = null;
        if (this.objectUrl) {
          URL.revokeObjectURL(this.objectUrl);
          this.objectUrl = null;
        }
        this.notify(false);
        resolve();
      };
      this.finishCurrent = finish;
      audio.onended = finish;
      audio.onerror = finish;
    });

    try {
      await audio.play();
    } catch (err) {
      this.finishCurrent?.();
      throw err;
    }
    await ended;
  }

  stop(): void {
    this.finishCurrent?.();
  }

  private notify(playing: boolean): void {
    for (const listener of this.listeners) {
      listener(playing);
    }
  }
}
