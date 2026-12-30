import { useCallback, useEffect, useRef, useState } from 'react';
import { buildApiWebSocketUrl, getAuthToken } from '../../api/client';
import { userMessageForCode } from '../../api/errors';
import { transcribeAudio } from '../../api/speech';
import { LivePcmMic, PcmRecorder, recordUtterance } from '../../lib/voiceRecorder';
import type { ChatSession } from '../../types/chat';
import type { SpeechSettings } from '../../types/memory';
import { PcmStreamPlayer } from './liveAudioPlayer';

export type VoiceControllerStatus =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'transcribing'
  | 'thinking'
  | 'speaking';

export interface VoiceLevelState {
  input: number;
  output: number;
  inputAt: number;
  outputAt: number;
}

export interface VoiceControllerDeps {
  enabled: boolean;
  activeSession: ChatSession | null;
  speechSettings: SpeechSettings;
  updateSpeechSettings: (patch: Partial<SpeechSettings>) => void;
  submitPrompt: (prompt: string) => void;
  cancelTurn: (sessionId: string) => void;
  isSpeaking: boolean;
  stopSpeaking: () => void;
  turnCompletionSeq: number;
  turnSettledSeq: number;
  setSuppressLocalTTS?: (suppressed: boolean) => void;
}

export interface VoiceController {
  status: VoiceControllerStatus;
  liveMode: boolean;
  supported: boolean;
  error: string | null;
  hint: string | null;
  levelsRef: { current: VoiceLevelState };
  togglePushToTalk: () => void;
  toggleLiveMode: () => void;
  stopVoice: () => void;
}

type LocalPhase = 'idle' | 'connecting' | 'listening' | 'transcribing' | 'thinking';

function levelFromRms(rms: number): number {
  if (!Number.isFinite(rms) || rms <= 0) return 0;
  return Math.min(1, Math.max(0, (rms - 0.006) * 7));
}

function pcm16Rms(samples: Int16Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const value = (samples[i] ?? 0) / 32768;
    sum += value * value;
  }
  return Math.sqrt(sum / samples.length);
}

const CONTRADICTION_HINTS = [
  'actually',
  'instead',
  'i meant',
  "don't",
  'do not',
  'never mind',
  'change of plan',
];

const STATUS_HINTS = [
  'status',
  'progress',
  'what are you doing',
  "what's happening",
  'how far',
  'are you done',
];

const CANCEL_PHRASES = ['stop', 'stop it', 'cancel', 'cancel it', 'abort', 'abort it'];

function normalizeTranscript(text: string): string {
  return text.toLowerCase().replace(/[.,!?;:]/g, '').replace(/\s+/g, ' ').trim();
}

function isBrowserVoiceSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof window !== 'undefined' &&
    (typeof window.AudioContext === 'function' ||
      typeof (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext ===
        'function')
  );
}

export function useVoiceController(deps: VoiceControllerDeps): VoiceController {
  const depsRef = useRef(deps);
  depsRef.current = deps;

  const [phase, setPhase] = useState<LocalPhase>('idle');
  const [liveMode, setLiveMode] = useState(false);
  const [liveAudioPlaying, setLiveAudioPlaying] = useState(false);
  const [supported] = useState<boolean>(() => isBrowserVoiceSupported());
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);

  const pttRecorderRef = useRef<PcmRecorder | null>(null);
  const pttStartingRef = useRef(false);
  const liveRef = useRef(false);
  const liveGenRef = useRef(0);
  const liveAbortRef = useRef<AbortController | null>(null);
  const liveSocketRef = useRef<WebSocket | null>(null);
  const liveMicRef = useRef<LivePcmMic | null>(null);
  const livePlayerRef = useRef<PcmStreamPlayer | null>(null);
  const liveAudioResetTimerRef = useRef<number | undefined>(undefined);
  const liveAudioPlayingRef = useRef(false);
  const outputGateUntilRef = useRef(0);
  const sttEnabled = deps.speechSettings.sttEnabled !== false;
  const levelsRef = useRef<VoiceLevelState>({
    input: 0,
    output: 0,
    inputAt: 0,
    outputAt: 0,
  });

  const status: VoiceControllerStatus = deps.isSpeaking
    ? 'speaking'
    : liveAudioPlaying
      ? 'speaking'
      : deps.activeSession?.inFlight
        ? 'thinking'
        : phase;

  const updateInputLevel = useCallback((rms: number) => {
    levelsRef.current.input = levelFromRms(rms);
    levelsRef.current.inputAt =
      typeof performance !== 'undefined' ? performance.now() : Date.now();
  }, []);

  const updateOutputLevel = useCallback((rms: number) => {
    levelsRef.current.output = levelFromRms(rms);
    levelsRef.current.outputAt =
      typeof performance !== 'undefined' ? performance.now() : Date.now();
  }, []);

  const resetLevels = useCallback(() => {
    levelsRef.current.input = 0;
    levelsRef.current.output = 0;
    levelsRef.current.inputAt = 0;
    levelsRef.current.outputAt = 0;
  }, []);

  const handleTranscript = useCallback((rawText: string): boolean => {
    const text = rawText.trim();
    if (!text) return false;
    const current = depsRef.current;
    const clean = normalizeTranscript(text);

    if (current.activeSession?.inFlight) {
      if (STATUS_HINTS.some((phrase) => clean === phrase || clean.includes(phrase))) {
        setHint('Assistant is still working on the active task.');
        return false;
      }
      if (CANCEL_PHRASES.includes(clean)) {
        current.cancelTurn(current.activeSession.id);
        setHint('Cancelled the active task.');
        return false;
      }
      if (CONTRADICTION_HINTS.some((phrase) => clean.includes(phrase))) {
        setHint('A task is still running — cancel it first or wait for it to finish.');
        return false;
      }
    }

    setHint(null);
    current.submitPrompt(text);
    return true;
  }, []);

  const transcribeBlob = useCallback(async (blob: Blob): Promise<string | null> => {
    setPhase('transcribing');
    try {
      const result = await transcribeAudio(blob);
      const text = (result.text ?? '').trim();
      setPhase('idle');
      if (!text) {
        setHint('No speech detected.');
        return null;
      }
      setError(null);
      return text;
    } catch (err) {
      setPhase('idle');
      setError(err instanceof Error ? err.message : 'Speech transcription failed');
      return null;
    }
  }, []);

  const startPushToTalk = useCallback(async () => {
    if (liveRef.current || pttStartingRef.current || pttRecorderRef.current) return;
    const current = depsRef.current;
    if (!current.enabled) {
      setError('Voice requires a live backend connection.');
      return;
    }
    if (current.speechSettings.sttEnabled === false) {
      setError('Voice input (STT) is turned off. Turn STT back on to use the microphone.');
      return;
    }
    current.stopSpeaking();
    setError(null);
    setHint(null);
    setPhase('connecting');
    pttStartingRef.current = true;
    const recorder = new PcmRecorder();
    try {
      await recorder.start((_samples, rms) => updateInputLevel(rms));
    } catch (err) {
      pttStartingRef.current = false;
      setPhase('idle');
      setError(err instanceof Error ? err.message : 'Microphone access failed');
      return;
    }
    pttStartingRef.current = false;
    if (liveRef.current) {
      recorder.cancel();
      setPhase('idle');
      return;
    }
    pttRecorderRef.current = recorder;
    setPhase('listening');
  }, [updateInputLevel]);

  const stopPushToTalk = useCallback(() => {
    const recorder = pttRecorderRef.current;
    pttRecorderRef.current = null;
    setPhase('idle');
    resetLevels();
    if (!recorder) return;
    const blob = recorder.stop();
    if (!blob || blob.size < 1000) {
      setHint('No audio captured.');
      return;
    }
    void transcribeBlob(blob).then((text) => {
      if (text) handleTranscript(text);
    });
  }, [handleTranscript, resetLevels, transcribeBlob]);

  const togglePushToTalk = useCallback(() => {
    if (pttRecorderRef.current) {
      stopPushToTalk();
      return;
    }
    void startPushToTalk();
  }, [startPushToTalk, stopPushToTalk]);

  // Local VAD -> STT -> assistant -> TTS fallback loop.
  const waitForIdle = useCallback((signal: AbortSignal, gen: number): Promise<void> => {
    return new Promise((resolve) => {
      const startedAt = Date.now();
      const finish = () => resolve();
      signal.addEventListener('abort', finish, { once: true });
      const check = () => {
        if (!liveRef.current || liveGenRef.current !== gen || signal.aborted) {
          signal.removeEventListener('abort', finish);
          resolve();
          return;
        }
        const current = depsRef.current;
        if (!current.isSpeaking && !current.activeSession?.inFlight) {
          signal.removeEventListener('abort', finish);
          resolve();
          return;
        }
        if (Date.now() - startedAt > 60_000) {
          signal.removeEventListener('abort', finish);
          resolve();
          return;
        }
        window.setTimeout(check, 100);
      };
      check();
    });
  }, []);

  const waitForTurnAndSpeech = useCallback(
    (seqBefore: number, signal: AbortSignal, gen: number): Promise<void> => {
      return new Promise((resolve) => {
        const startedAt = Date.now();
        const finish = () => resolve();
        signal.addEventListener('abort', finish, { once: true });
        const check = () => {
          if (!liveRef.current || liveGenRef.current !== gen || signal.aborted) {
            signal.removeEventListener('abort', finish);
            resolve();
            return;
          }
          const current = depsRef.current;
          const completed =
            current.turnSettledSeq > seqBefore &&
            !current.isSpeaking &&
            !current.activeSession?.inFlight;
          if (completed || Date.now() - startedAt > 180_000) {
            signal.removeEventListener('abort', finish);
            resolve();
            return;
          }
          window.setTimeout(check, 100);
        };
        check();
      });
    },
    []
  );

  const runLocalLiveLoop = useCallback(
    async (gen: number) => {
      while (liveRef.current && liveGenRef.current === gen) {
        const controller = new AbortController();
        liveAbortRef.current = controller;
        await waitForIdle(controller.signal, gen);
        if (!liveRef.current || liveGenRef.current !== gen) break;

        setPhase('listening');
        let recorded;
        try {
          recorded = await recordUtterance({
            signal: controller.signal,
            onLevel: updateInputLevel,
          });
        } catch (err) {
          if (liveRef.current && liveGenRef.current === gen) {
            setError(err instanceof Error ? err.message : 'Microphone capture failed');
          }
          break;
        }
        if (!liveRef.current || liveGenRef.current !== gen) break;
        if (!recorded) continue;

        const text = await transcribeBlob(recorded.blob);
        if (!liveRef.current || liveGenRef.current !== gen) break;
        if (!text) continue;

        const seqBefore = depsRef.current.turnSettledSeq;
        const submitted = handleTranscript(text);
        if (submitted) {
          await waitForTurnAndSpeech(seqBefore, controller.signal, gen);
        }
        if (liveAbortRef.current === controller) {
          liveAbortRef.current = null;
        }
      }
    },
    [handleTranscript, transcribeBlob, updateInputLevel, waitForIdle, waitForTurnAndSpeech]
  );

  const closeCloudLive = useCallback((markStopped: boolean) => {
    const socket = liveSocketRef.current;
    liveSocketRef.current = null;
    if (socket) {
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      try {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: 'stop' }));
        }
      } catch {
        // Socket may already be closing.
      }
      try {
        socket.close();
      } catch {
        // Socket close is best effort during teardown.
      }
    }
    const mic = liveMicRef.current;
    liveMicRef.current = null;
    if (mic) mic.stop();
    const player = livePlayerRef.current;
    livePlayerRef.current = null;
    if (player) player.close();
    if (liveAudioResetTimerRef.current !== undefined) {
      window.clearTimeout(liveAudioResetTimerRef.current);
      liveAudioResetTimerRef.current = undefined;
    }
    const levels = levelsRef.current;
    levels.input = 0;
    levels.output = 0;
    liveAudioPlayingRef.current = false;
    outputGateUntilRef.current = 0;
    setLiveAudioPlaying(false);
    setPhase('idle');
    if (markStopped) {
      liveRef.current = false;
      liveGenRef.current += 1;
      setLiveMode(false);
      depsRef.current.setSuppressLocalTTS?.(false);
    }
  }, []);

  const runCloudLiveLoop = useCallback(
    async (gen: number) => {
      const current = depsRef.current;
      const sessionId = current.activeSession?.id;
      const wsUrl = buildApiWebSocketUrl('/api/voice/live', {
        session_id: sessionId,
        token: getAuthToken(),
      });
      const player = new PcmStreamPlayer();
      player.prime();
      livePlayerRef.current = player;
      const ws = new WebSocket(wsUrl);
      ws.binaryType = 'arraybuffer';
      liveSocketRef.current = ws;
      let mic: LivePcmMic | null = null;
      let micStarted = false;
      let finished = false;

      const cleanup = () => {
        if (finished) return;
        finished = true;
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        if (mic) {
          mic.stop();
          if (liveMicRef.current === mic) liveMicRef.current = null;
          mic = null;
        }
        if (liveSocketRef.current === ws) liveSocketRef.current = null;
        if (livePlayerRef.current === player) livePlayerRef.current = null;
        player.close();
        if (liveAudioResetTimerRef.current !== undefined) {
          window.clearTimeout(liveAudioResetTimerRef.current);
          liveAudioResetTimerRef.current = undefined;
        }
        liveAudioPlayingRef.current = false;
        outputGateUntilRef.current = 0;
        setLiveAudioPlaying(false);
        if (liveRef.current && liveGenRef.current === gen) {
          liveRef.current = false;
          liveGenRef.current += 1;
          setLiveMode(false);
          setPhase('idle');
          depsRef.current.setSuppressLocalTTS?.(false);
        }
      };

      const fail = (message: string) => {
        if (finished || liveGenRef.current !== gen) return;
        setError(message);
        cleanup();
      };

      ws.onmessage = (event) => {
        if (finished) return;
        if (typeof event.data === 'string') {
          let payload: Record<string, unknown>;
          try {
            payload = JSON.parse(event.data) as Record<string, unknown>;
          } catch {
            return;
          }
          const type = String(payload.type ?? '');
          if (type === 'ready') {
            setError(null);
            setPhase('listening');
            if (!micStarted) {
              micStarted = true;
              mic = new LivePcmMic();
              liveMicRef.current = mic;
              void mic
                .start((pcm, rms) => {
                  const now =
                    typeof performance !== 'undefined'
                      ? performance.now()
                      : Date.now();
                  // Half-duplex guard: never stream our own speaker output back
                  // into the live model (prevents self-triggering speech loops).
                  if (
                    liveAudioPlayingRef.current ||
                    now < outputGateUntilRef.current
                  ) {
                    return;
                  }
                  updateInputLevel(rms);
                  if (ws.readyState !== WebSocket.OPEN) return;
                  const buffer = pcm.buffer.slice(
                    pcm.byteOffset,
                    pcm.byteOffset + pcm.byteLength
                  );
                  try {
                    ws.send(buffer);
                  } catch {
                    // Ignore sends racing with socket close.
                  }
                })
                .catch((err) => {
                  fail(err instanceof Error ? err.message : 'Microphone capture failed');
                });
            }
          } else if (type === 'status') {
            const serverStatus = String(payload.status ?? '');
            if (serverStatus === 'working') {
              setPhase('thinking');
            } else if (serverStatus === 'ready') {
              setPhase('listening');
            }
          } else if (type === 'interrupted') {
            player.clear();
            levelsRef.current.output = 0;
            liveAudioPlayingRef.current = false;
            outputGateUntilRef.current =
              (typeof performance !== 'undefined'
                ? performance.now()
                : Date.now()) + 200;
            setLiveAudioPlaying(false);
            setPhase('listening');
          } else if (type === 'turn_complete') {
            setPhase('listening');
            if (liveAudioResetTimerRef.current !== undefined) {
              window.clearTimeout(liveAudioResetTimerRef.current);
            }
            const checkAudioDrained = () => {
              if (!liveRef.current || liveGenRef.current !== gen) {
                liveAudioResetTimerRef.current = undefined;
                return;
              }
              if (player.remainingMs() > 12) {
                liveAudioResetTimerRef.current = window.setTimeout(checkAudioDrained, 60);
                return;
              }
              liveAudioResetTimerRef.current = undefined;
              liveAudioPlayingRef.current = false;
              outputGateUntilRef.current =
                (typeof performance !== 'undefined'
                  ? performance.now()
                  : Date.now()) + 250;
              levelsRef.current.output = 0;
              setLiveAudioPlaying(false);
            };
            liveAudioResetTimerRef.current = window.setTimeout(checkAudioDrained, 60);
          } else if (type === 'error') {
            const code = typeof payload.code === 'string' ? payload.code : undefined;
            fail(userMessageForCode(code));
          }
          return;
        }
        if (event.data instanceof ArrayBuffer) {
          if (event.data.byteLength < 2) return;
          const pcm = new Int16Array(event.data);
          liveAudioPlayingRef.current = true;
          outputGateUntilRef.current =
            (typeof performance !== 'undefined'
              ? performance.now()
              : Date.now()) + 1000;
          updateOutputLevel(pcm16Rms(pcm));
          setLiveAudioPlaying(true);
          player.enqueuePcm16(pcm, 24000);
        }
      };
      ws.onerror = () => {
        fail('Could not connect to Gemini Live voice service');
      };
      ws.onclose = () => {
        if (!finished && liveRef.current && liveGenRef.current === gen) {
          setHint('Live voice session ended.');
        }
        cleanup();
      };
    },
    [updateInputLevel, updateOutputLevel]
  );

  const stopVoice = useCallback(() => {
    liveRef.current = false;
    liveGenRef.current += 1;
    liveAbortRef.current?.abort();
    liveAbortRef.current = null;
    closeCloudLive(false);
    if (pttRecorderRef.current) {
      pttRecorderRef.current.cancel();
      pttRecorderRef.current = null;
    }
    setLiveMode(false);
    setPhase('idle');
    setLiveAudioPlaying(false);
    resetLevels();
    depsRef.current.setSuppressLocalTTS?.(false);
    depsRef.current.stopSpeaking();
  }, [closeCloudLive, resetLevels]);

  const toggleLiveMode = useCallback(() => {
    if (liveRef.current) {
      stopVoice();
      return;
    }
    const current = depsRef.current;
    if (!current.enabled) {
      setError('Voice requires a live backend connection.');
      return;
    }
    if (current.speechSettings.sttEnabled === false) {
      setError('Voice input (STT) is turned off. Turn STT back on to start live voice.');
      return;
    }
    if (!supported) {
      setError('Microphone capture is not supported in this browser.');
      return;
    }
    if (pttRecorderRef.current) {
      pttRecorderRef.current.cancel();
      pttRecorderRef.current = null;
    }
    current.stopSpeaking();
    setError(null);
    setHint(null);
    setPhase('connecting');
    resetLevels();
    liveRef.current = true;
    liveGenRef.current += 1;
    const gen = liveGenRef.current;
    setLiveMode(true);
    const useLocal =
      current.speechSettings.liveEnabled === false ||
      current.speechSettings.liveProvider === 'local';
    if (useLocal) {
      if (!current.speechSettings.enabled) {
        current.updateSpeechSettings({ enabled: true });
      }
      current.setSuppressLocalTTS?.(false);
      void runLocalLiveLoop(gen);
    } else {
      current.setSuppressLocalTTS?.(true);
      void runCloudLiveLoop(gen);
    }
  }, [resetLevels, runCloudLiveLoop, runLocalLiveLoop, stopVoice, supported]);

  useEffect(() => {
    if (sttEnabled) {
      setHint((previous) =>
        previous === 'Voice input (STT) is off.' ? null : previous
      );
      return;
    }
    if (pttRecorderRef.current) {
      pttRecorderRef.current.cancel();
      pttRecorderRef.current = null;
    }
    if (liveRef.current) {
      stopVoice();
    }
    setPhase('idle');
    setError(null);
    setHint('Voice input (STT) is off.');
  }, [sttEnabled, stopVoice]);

  useEffect(() => {
    return () => {
      liveRef.current = false;
      liveGenRef.current += 1;
      liveAbortRef.current?.abort();
      if (pttRecorderRef.current) {
        pttRecorderRef.current.cancel();
        pttRecorderRef.current = null;
      }
      const socket = liveSocketRef.current;
      liveSocketRef.current = null;
      if (socket) {
        socket.onclose = null;
        try {
          socket.close();
        } catch {
          // Ignore teardown close errors.
        }
      }
      const mic = liveMicRef.current;
      liveMicRef.current = null;
      if (mic) mic.stop();
      const player = livePlayerRef.current;
      livePlayerRef.current = null;
      if (player) player.close();
      if (liveAudioResetTimerRef.current !== undefined) {
        window.clearTimeout(liveAudioResetTimerRef.current);
        liveAudioResetTimerRef.current = undefined;
      }
    };
  }, []);

  return {
    status,
    liveMode,
    supported,
    error,
    hint,
    levelsRef,
    togglePushToTalk,
    toggleLiveMode,
    stopVoice,
  };
}
