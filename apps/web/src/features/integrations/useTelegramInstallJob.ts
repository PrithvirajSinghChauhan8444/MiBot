import { useCallback, useEffect, useRef, useState } from 'react';
import { toUserErrorMessage } from '../../api/errors';
import {
  cancelTelegramCredentialAutomation,
  cancelTelegramInstall,
  getTelegramCredentialAutomation,
  getTelegramInstallJob,
  startTelegramCredentialAutomation,
  startTelegramInstall,
  type TelegramInstallJob,
} from '../../api/integrations';

const POLL_INTERVAL_MS = 700;

export interface TelegramJobApi {
  start: () => Promise<TelegramInstallJob>;
  get: () => Promise<TelegramInstallJob>;
  cancel: () => Promise<TelegramInstallJob>;
}

export function useTelegramJob(
  api: TelegramJobApi,
  onFinished: (job: TelegramInstallJob) => void | Promise<void>
) {
  const [job, setJob] = useState<TelegramInstallJob | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;

  const stopPolling = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const poll = useCallback(async () => {
    try {
      const next = await api.get();
      setJob(next);
      if (next.running) {
        timerRef.current = window.setTimeout(() => {
          void poll();
        }, POLL_INTERVAL_MS);
        return;
      }
      setBusy(false);
      await onFinishedRef.current(next);
    } catch (err) {
      stopPolling();
      setBusy(false);
      setError(toUserErrorMessage(err, 'Lost track of the Telegram setup job'));
    }
  }, [api, stopPolling]);

  const start = useCallback(async () => {
    stopPolling();
    setError(null);
    setBusy(true);
    try {
      const started = await api.start();
      setJob(started);
      if (started.running) {
        timerRef.current = window.setTimeout(() => {
          void poll();
        }, 400);
        return;
      }
      setBusy(false);
      await onFinishedRef.current(started);
    } catch (err) {
      setBusy(false);
      setError(toUserErrorMessage(err, 'Failed to start Telegram setup job'));
    }
  }, [api, poll, stopPolling]);

  const cancel = useCallback(async () => {
    try {
      const next = await api.cancel();
      setJob(next);
      if (!next.running) {
        stopPolling();
        setBusy(false);
        await onFinishedRef.current(next);
      }
    } catch (err) {
      setError(toUserErrorMessage(err, 'Failed to cancel Telegram setup job'));
    }
  }, [api, stopPolling]);

  useEffect(() => () => stopPolling(), [stopPolling]);

  return { job, busy, error, start, cancel, clearError: () => setError(null) };
}

const INSTALL_JOB_API: TelegramJobApi = {
  start: startTelegramInstall,
  get: getTelegramInstallJob,
  cancel: cancelTelegramInstall,
};

const CREDENTIAL_JOB_API: TelegramJobApi = {
  start: startTelegramCredentialAutomation,
  get: getTelegramCredentialAutomation,
  cancel: cancelTelegramCredentialAutomation,
};

export function useTelegramInstallJob(
  onFinished: (job: TelegramInstallJob) => void | Promise<void>
) {
  return useTelegramJob(INSTALL_JOB_API, onFinished);
}

export function useTelegramCredentialJob(
  onFinished: (job: TelegramInstallJob) => void | Promise<void>
) {
  return useTelegramJob(CREDENTIAL_JOB_API, onFinished);
}
