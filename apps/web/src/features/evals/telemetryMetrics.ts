import type { EvalTelemetryBucket, EvalTelemetryTurn } from '../../types/evals';

export type TelemetryWindowMinutes = 0 | 5 | 15 | 60;
export type TelemetryStatusFilter = 'all' | 'ok' | 'error' | 'cancelled';
export type TelemetryOutcome = 'ok' | 'failed' | 'cancelled';

export interface DerivedTelemetryBucket {
  label: string;
  ok: number;
  failed: number;
  cancelled: number;
  promptTokens: number;
  completionTokens: number;
  avgTotalMs: number;
  p95TotalMs: number;
}

export function telemetryOutcome(status: string): TelemetryOutcome {
  if (status === 'ok' || status === 'passed') return 'ok';
  if (status === 'cancelled') return 'cancelled';
  return 'failed';
}

export function formatTelemetryMs(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (value >= 1000) return `${(value / 1000).toFixed(2)}s`;
  return `${Math.round(value)}ms`;
}

export function formatTelemetryNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toLocaleString('en-US');
}

export function formatTelemetryCompact(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'n/a';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return `${Math.round(value)}`;
}

export function formatTelemetryTime(value: string | undefined, withSeconds = false): string {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    ...(withSeconds ? { second: '2-digit' as const } : {}),
  });
}

export function formatUptime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0s';
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m ${Math.floor(seconds % 60)}s`;
}

export function filterTelemetryTurns(
  turns: EvalTelemetryTurn[],
  windowMinutes: TelemetryWindowMinutes,
  statusFilter: TelemetryStatusFilter
): EvalTelemetryTurn[] {
  const cutoff = windowMinutes > 0 ? Date.now() - windowMinutes * 60_000 : null;
  return turns.filter((turn) => {
    if (statusFilter !== 'all' && telemetryOutcome(turn.status) !== statusFilter) {
      return false;
    }
    if (cutoff !== null) {
      const parsed = Date.parse(turn.finishedAt);
      if (Number.isFinite(parsed) && parsed < cutoff) return false;
    }
    return true;
  });
}

export function buildOutcomeCounts(turns: EvalTelemetryTurn[]): {
  ok: number;
  failed: number;
  cancelled: number;
  total: number;
  successRatePct: number;
} {
  let ok = 0;
  let failed = 0;
  let cancelled = 0;
  for (const turn of turns) {
    const outcome = telemetryOutcome(turn.status);
    if (outcome === 'ok') ok += 1;
    else if (outcome === 'cancelled') cancelled += 1;
    else failed += 1;
  }
  const total = ok + failed + cancelled;
  return {
    ok,
    failed,
    cancelled,
    total,
    successRatePct: total > 0 ? (ok / total) * 100 : 0,
  };
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
}

function emptyBucket(label: string): DerivedTelemetryBucket {
  return {
    label,
    ok: 0,
    failed: 0,
    cancelled: 0,
    promptTokens: 0,
    completionTokens: 0,
    avgTotalMs: 0,
    p95TotalMs: 0,
  };
}

export function buildDerivedBuckets(
  turns: EvalTelemetryTurn[],
  bucketTarget = 8
): DerivedTelemetryBucket[] {
  if (turns.length === 0) return [];
  const chronological = [...turns].reverse();
  const times = chronological
    .map((turn) => Date.parse(turn.finishedAt))
    .filter((value) => Number.isFinite(value));
  const useTimeBuckets =
    times.length >= 2 && Math.max(...times) - Math.min(...times) > 0;

  const progress: Array<{
    label: string;
    turns: EvalTelemetryTurn[];
  }> = [];

  if (useTimeBuckets) {
    const min = Math.min(...times);
    const max = Math.max(...times);
    const count = Math.max(2, Math.min(bucketTarget, chronological.length));
    const step = Math.max(1, (max - min) / count);
    for (let i = 0; i < count; i += 1) {
      const start = min + step * i;
      const end = i === count - 1 ? max + 1 : start + step;
      const label = new Date(start).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      const bucketTurns = chronological.filter((turn) => {
        const parsed = Date.parse(turn.finishedAt);
        return Number.isFinite(parsed) && parsed >= start && parsed < end;
      });
      progress.push({ label, turns: bucketTurns });
    }
  } else {
    const count = Math.min(bucketTarget, chronological.length);
    const chunkSize = Math.ceil(chronological.length / count);
    for (let i = 0; i < count; i += 1) {
      const chunk = chronological.slice(i * chunkSize, (i + 1) * chunkSize);
      if (chunk.length === 0) continue;
      const parsedTimes = chunk
        .map((turn) => Date.parse(turn.finishedAt))
        .filter((value) => Number.isFinite(value));
      const label = parsedTimes.length > 0
        ? new Date(Math.min(...parsedTimes)).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })
        : `#${i + 1}`;
      progress.push({ label, turns: chunk });
    }
  }

  return progress.map(({ label, turns: bucketTurns }) => {
    const bucket = emptyBucket(label);
    const durations: number[] = [];
    for (const turn of bucketTurns) {
      const outcome = telemetryOutcome(turn.status);
      if (outcome === 'ok') bucket.ok += 1;
      else if (outcome === 'cancelled') bucket.cancelled += 1;
      else bucket.failed += 1;
      bucket.promptTokens += turn.promptTokens ?? 0;
      bucket.completionTokens += turn.completionTokens ?? 0;
      durations.push(turn.totalMs);
    }
    bucket.avgTotalMs = durations.length
      ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length)
      : 0;
    bucket.p95TotalMs = Math.round(percentile(durations, 95));
    return bucket;
  });
}

export function backendSeriesToDerived(
  series: EvalTelemetryBucket[]
): DerivedTelemetryBucket[] {
  return series.map((bucket) => ({
    label: bucket.label,
    ok: bucket.completed,
    failed: bucket.failed,
    cancelled: bucket.cancelled,
    promptTokens: bucket.promptTokens,
    completionTokens: bucket.completionTokens,
    avgTotalMs: bucket.avgTotalMs,
    p95TotalMs: bucket.p95TotalMs,
  }));
}
