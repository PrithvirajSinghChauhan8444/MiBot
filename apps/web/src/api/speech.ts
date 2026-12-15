import { apiRequest, buildApiUrl, getAuthToken } from './client';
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
    }),
  });
  if (!response.ok) {
    const rawErr = (await response.text().catch(() => '')).trim();
    throw new Error(rawErr || `Speech synthesis failed (${response.status})`);
  }
  return response.blob();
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
  };
}
