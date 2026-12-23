export interface DaemonInfo {
  name: string;
  state: string;
  detail: string;
  active: boolean;
  controllable: boolean;
}

export type DaemonAction = 'start' | 'stop' | 'restart';
