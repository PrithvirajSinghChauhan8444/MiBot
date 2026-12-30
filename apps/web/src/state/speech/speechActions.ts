import { synthesizeSpeechWav } from '../../api/speech';
import type { SpeechSettings } from '../../types/memory';
import { SpeechPlaybackController } from './speechPlayer';

export function buildSpeechUpdatePayload(next: SpeechSettings): {
  enabled: boolean;
  engine: 'kokoro' | 'piper';
  speed: number;
  voice_kokoro?: string;
  voice_piper?: string;
  stt_enabled?: boolean;
  stt_model?: string;
} {
  const cleanVoice = next.voice.replace(/\s*\(.*\)$/, '').trim();
  const engine: 'kokoro' | 'piper' = cleanVoice.endsWith('.onnx')
    ? 'piper'
    : 'kokoro';
  return {
    enabled: next.enabled,
    engine,
    speed: next.speed,
    ...(engine === 'piper'
      ? { voice_piper: cleanVoice }
      : { voice_kokoro: cleanVoice }),
    ...(next.sttEnabled !== undefined ? { stt_enabled: next.sttEnabled } : {}),
    ...(next.sttModel ? { stt_model: next.sttModel } : {}),
  };
}

export async function playSynthesizedSpeech(
  text: string,
  settings: SpeechSettings,
  controller?: SpeechPlaybackController,
  context?: { userPrompt?: string; channel?: string }
): Promise<void> {
  if (!settings.enabled || !text.trim()) return;
  const cleanVoice = settings.voice.replace(/\s*\(.*\)$/, '').trim();
  const engine: 'kokoro' | 'piper' = cleanVoice.endsWith('.onnx')
    ? 'piper'
    : settings.engine;
  const wavBlob = await synthesizeSpeechWav(text, {
    engine,
    voice: cleanVoice,
    speed: settings.speed,
    summarize: true,
    userPrompt: context?.userPrompt,
    channel: context?.channel ?? 'web',
  });
  const player = controller ?? new SpeechPlaybackController();
  await player.play(wavBlob);
}
