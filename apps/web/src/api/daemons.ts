import { apiRequest, USE_MOCKS } from './client';
import type { DaemonAction, DaemonInfo } from '../types/daemons';

interface BackendDaemon {
  name?: string;
  state?: string;
  detail?: string;
  active?: boolean;
  controllable?: boolean;
}

const LEGACY_CONTROLLABLE = new Set([
  'gmail-watcher',
  'gmail',
  'scheduler-daemon',
  'scheduler',
  'py-bridge-pipe',
  'bridge',
  'python',
]);

const MOCK_DAEMONS: DaemonInfo[] = [
  {
    name: 'gmail-watcher',
    state: 'RUNNING',
    detail: '2 account(s) active [personal:running, campus:running]',
    active: true,
    controllable: true,
  },
  {
    name: 'scheduler-daemon',
    state: 'RUNNING',
    detail: '4 active (12 total, 0 ringing, 128 runs)',
    active: true,
    controllable: true,
  },
  {
    name: 'py-bridge-pipe',
    state: 'RUNNING',
    detail: 'kernel anonymous stdio pipes (fd 3/4)',
    active: true,
    controllable: true,
  },
  {
    name: 'session-governor',
    state: 'SYNCED',
    detail: 'SQLite WAL session store & timeline',
    active: true,
    controllable: false,
  },
  {
    name: 'priority-queue',
    state: 'ACTIVE',
    detail: 'interactive & autonomous turn queue',
    active: true,
    controllable: false,
  },
];

function mapDaemonStatus(raw: BackendDaemon): DaemonInfo {
  const name = raw.name?.trim() || 'unknown-daemon';
  return {
    name,
    state: raw.state?.trim() || 'UNKNOWN',
    detail: raw.detail?.trim() || '',
    active: Boolean(raw.active),
    controllable:
      typeof raw.controllable === 'boolean'
        ? raw.controllable
        : LEGACY_CONTROLLABLE.has(name),
  };
}

export async function listDaemons(): Promise<DaemonInfo[]> {
  if (USE_MOCKS) {
    return MOCK_DAEMONS.map((daemon) => ({ ...daemon }));
  }
  const res = await apiRequest<{ daemons?: BackendDaemon[] }>('/api/daemons');
  return (res.daemons ?? []).map(mapDaemonStatus);
}

export async function controlDaemon(
  name: string,
  action: DaemonAction
): Promise<DaemonInfo[]> {
  if (USE_MOCKS) {
    return MOCK_DAEMONS.map((daemon) => {
      if (daemon.name !== name) return { ...daemon };
      const stopped = action === 'stop';
      return {
        ...daemon,
        active: !stopped,
        state: stopped ? 'STOPPED' : 'RUNNING',
      };
    });
  }
  const res = await apiRequest<{ daemons?: BackendDaemon[] }>('/api/daemons', {
    method: 'POST',
    body: { name, action },
  });
  return (res.daemons ?? []).map(mapDaemonStatus);
}
