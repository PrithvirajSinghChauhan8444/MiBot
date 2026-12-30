import { apiErrorFromResponse, apiRequest, buildApiUrl, getAuthToken } from './client';
import type { SpeechSettings } from '../types/memory';

export interface BackendSpeechConfig {
  enabled?: boolean;
  engine: 'kokoro' | 'piper';
  speed: number;
  voice_kokoro: string;
  voice_piper: string;
  voice_piper_hi?: string;
  voice_piper_en?: string;
  sample_rate_hz?: number;
  stt_enabled?: boolean;
  stt_model?: string;
  live_enabled?: boolean;
  live_provider?: 'google' | 'local';
  live_model?: string;
  live_voice?: string;
}

export interface TranscriptionResult {
  text: string;
  language?: string;
  duration_seconds?: number;
}

export async function getSpeechConfig(): Promise<BackendSpeechConfig> {
  return apiRequest<BackendSpeechConfig>('/api/speech');
}

export async function updateSpeechConfig(
  patch: Partial<{
    enabled: boolean;
    engine: 'kokoro' | 'piper';
    speed: number;
    voice_kokoro: string;
    voice_piper: string;
    stt_enabled: boolean;
    stt_model: string;
    live_enabled: boolean;
    live_provider: 'google' | 'local';
    live_model: string;
    live_voice: string;
  }>
): Promise<BackendSpeechConfig> {
  const res = await apiRequest<{ status: string; config: BackendSpeechConfig }>(
    '/api/speech',
    {
      method: 'POST',
      body: patch,
    }
  );
  return res.config;
}

export async function synthesizeSpeechWav(
  text: string,
  opts?: {
    engine?: 'kokoro' | 'piper';
    voice?: string;
    speed?: number;
    summarize?: boolean;
    userPrompt?: string;
    channel?: string;
  }
): Promise<Blob> {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  const token = getAuthToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const response = await fetch(buildApiUrl('/api/speech/synthesize'), {
    method: 'POST',
    headers,
    credentials: 'include',
    body: JSON.stringify({
      text,
      format: 'wav',
      play: false,
      ...(opts?.engine ? { engine: opts.engine } : {}),
      ...(opts?.voice ? { voice: opts.voice } : {}),
      ...(opts?.speed !== undefined ? { speed: opts.speed } : {}),
      ...(opts?.summarize ? { summarize: true } : {}),
      ...(opts?.userPrompt ? { user_prompt: opts.userPrompt } : {}),
      ...(opts?.channel ? { channel: opts.channel } : {}),
    }),
  });
  if (!response.ok) {
    throw await apiErrorFromResponse(response);
  }
  return response.blob();
}

export async function transcribeAudio(
  audio: Blob,
  model?: string
): Promise<TranscriptionResult> {
  const form = new FormData();
  form.append('file', audio, 'utterance.wav');
  if (model) {
    form.append('model', model);
  }
  return apiRequest<TranscriptionResult>('/api/speech/transcribe', {
    method: 'POST',
    body: form,
  });
}

export function mapBackendSpeechToSettings(
  cfg: BackendSpeechConfig,
  enabledFallback = true
): SpeechSettings {
  const voice =
    cfg.engine === 'piper' ? cfg.voice_piper : cfg.voice_kokoro;
  return {
    enabled: cfg.enabled ?? enabledFallback,
    engine: cfg.engine,
    voice,
    speed: cfg.speed || 1.0,
    sttEnabled: cfg.stt_enabled ?? true,
    sttModel: cfg.stt_model,
    liveEnabled: cfg.live_enabled ?? true,
    liveProvider: cfg.live_provider ?? 'google',
    liveModel: cfg.live_model,
    liveVoice: cfg.live_voice,
  };
}
