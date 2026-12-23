import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  CalendarClock,
  History,
  ListChecks,
  LoaderCircle,
  Play,
  RefreshCw,
  TriangleAlert,
} from 'lucide-react';
import { USE_MOCKS } from '../../api/client';
import {
  listScheduleHistory,
  listSchedules,
  triggerScheduleItem,
  type BackendScheduleRunRecord,
  type BackendScheduledItem,
} from '../../api/schedule';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { useWorkspace } from '../../state/WorkspaceContext';
import { formatDaemonState } from './daemonPresentation';

const POLL_INTERVAL_MS = 10000;

const KIND_LABELS: Record<string, string> = {
  alarm: 'Alarm',
  schedule: 'Schedule',
  smart_schedule: 'Smart schedule',
  smart_routine: 'Smart routine',
  script: 'Script',
};

const MOCK_ITEMS: BackendScheduledItem[] = [
  {
    id: 'mock-alarm-1',
    name: 'Morning standup',
    description: 'Weekday reminder before the team check-in',
    kind: 'alarm',
    trigger_type: 'time',
    status: 'active',
    schedule_expr: '0 9 * * 1-5',
    next_run_at: '2026-12-19T09:00:00Z',
    run_count: 12,
    created_at: '2026-12-01T08:00:00Z',
  },
  {
    id: 'mock-schedule-1',
    name: 'Overnight inbox digest',
    description: 'Summarize unread mail and flag deadlines',
    kind: 'schedule',
    trigger_type: 'time',
    status: 'active',
    schedule_expr: '0 8 * * *',
    next_run_at: '2026-12-19T08:00:00Z',
    run_count: 34,
    created_at: '2026-12-01T08:00:00Z',
  },
];

const MOCK_RUNS: BackendScheduleRunRecord[] = [
  {
    id: 2,
    item_id: 'mock-alarm-1',
    item_name: 'Morning standup',
    kind: 'alarm',
    status: 'success',
    notified: true,
    output_summary: 'Alarm rang and toast delivered',
    duration_ms: 48,
    executed_at: '2026-12-18T09:00:00Z',
  },
  {
    id: 1,
    item_id: 'mock-schedule-1',
    item_name: 'Overnight inbox digest',
    kind: 'schedule',
    status: 'success',
    notified: true,
    output_summary: '3 messages need attention before noon',
    duration_ms: 1240,
    executed_at: '2026-12-18T08:00:00Z',
  },
];

function formatWhen(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function itemStatusTone(status: string): 'emerald' | 'amber' | 'neutral' | 'rose' {
  switch (status.toLowerCase()) {
    case 'active':
    case 'ringing':
      return 'emerald';
    case 'paused':
    case 'snoozed':
      return 'amber';
    case 'disabled':
      return 'rose';
    default:
      return 'neutral';
  }
}

function runStatusTone(status: string): 'emerald' | 'amber' | 'neutral' | 'rose' {
  switch (status.toLowerCase()) {
    case 'success':
      return 'emerald';
    case 'error':
      return 'rose';
    case 'deferred':
    case 'skipped':
      return 'amber';
    default:
      return 'neutral';
  }
}

export const SchedulerDaemonPanel: React.FC = () => {
  const { setActiveRoute } = useWorkspace();
  const [items, setItems] = useState<BackendScheduledItem[]>(() =>
    USE_MOCKS ? MOCK_ITEMS : []
  );
  const [runs, setRuns] = useState<BackendScheduleRunRecord[]>(() =>
    USE_MOCKS ? MOCK_RUNS : []
  );
  const [loading, setLoading] = useState(!USE_MOCKS);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [triggeringId, setTriggeringId] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (USE_MOCKS) return;
    if (!silent) setLoading(true);
    try {
      const [nextItems, nextRuns] = await Promise.all([
        listSchedules(),
        listScheduleHistory(20),
      ]);
      setItems(nextItems);
      setRuns(nextRuns);
      setError(null);
    } catch (err) {
      if (!silent) {
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to load scheduler activity'
        );
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (USE_MOCKS) return;
    void load();
    const timer = window.setInterval(() => void load(true), POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  const handleRefresh = () => {
    setRefreshing(true);
    void load().finally(() => setRefreshing(false));
  };

  const handleTrigger = async (item: BackendScheduledItem) => {
    setTriggeringId(item.id);
    setError(null);
    if (USE_MOCKS) {
      const now = new Date().toISOString();
      setItems((prev) =>
        prev.map((entry) =>
          entry.id === item.id
            ? {
                ...entry,
                run_count: (entry.run_count ?? 0) + 1,
                last_run_at: now,
              }
            : entry
        )
      );
      setRuns((prev) => [
        {
          id: Date.now(),
          item_id: item.id,
          item_name: item.name,
          kind: item.kind,
          status: 'success',
          notified: false,
          output_summary: 'Triggered manually from the daemon page',
          duration_ms: 36,
          executed_at: now,
        },
        ...prev,
      ]);
      setTriggeringId(null);
      return;
    }
    try {
      await triggerScheduleItem(item.id);
      await load(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Failed to run ${item.name}`
      );
    } finally {
      setTriggeringId(null);
    }
  };

  const openSchedule = () => {
    setActiveRoute('schedule');
  };

  const activeItems = items.filter((item) => {
    const status = item.status.toLowerCase();
    return status !== 'completed' && status !== 'disabled';
  }).length;
  const totalRuns = items.reduce((sum, item) => sum + (item.run_count ?? 0), 0);

  return (
    <section className="me2-scroll min-h-0 flex-1 overflow-y-auto pt-3 pr-1">
      <div className="flex flex-wrap items-start justify-between gap-2 pb-3">
        <div>
          <h2 className="text-[17px] font-semibold text-[#F5F5F5]">
            Scheduler activity
          </h2>
          <p className="mt-0.5 max-w-2xl text-[14px] leading-relaxed text-[#A6A6A6]">
            Everything the scheduler daemon is watching: alarms, routines,
            autonomous prompts, and recent runs. Run items now or manage them in
            Schedule.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={openSchedule}
            aria-label="Open Schedule"
          >
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            Open Schedule
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleRefresh}
            disabled={refreshing || loading}
            aria-label="Refresh scheduler activity"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#4A2320] bg-[#1A0F0E] px-4 py-2.5 text-[14px] text-[#FFB4AC]"
        >
          <span className="flex items-start gap-2">
            <TriangleAlert
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            {error}
          </span>
          <button
            type="button"
            onClick={handleRefresh}
            className="rounded-lg px-2 py-1 text-[13px] font-medium text-[#FFD0CA] transition-colors hover:bg-[#2A1715] cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#303030] bg-[#141414] p-3.5">
          <div className="flex items-center gap-1.5 text-[13px] font-medium text-[#8F8F8F]">
            <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
            Scheduled items
          </div>
          <div className="mt-1 text-[24px] font-semibold tabular-nums text-[#F5F5F5]">
            {loading ? '—' : items.length}
          </div>
        </div>
        <div className="rounded-2xl border border-[#303030] bg-[#141414] p-3.5">
          <div className="flex items-center gap-1.5 text-[13px] font-medium text-[#8F8F8F]">
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            Active
          </div>
          <div className="mt-1 text-[24px] font-semibold tabular-nums text-[#F5F5F5]">
            {loading ? '—' : activeItems}
          </div>
        </div>
        <div className="col-span-2 rounded-2xl border border-[#303030] bg-[#141414] p-3.5 sm:col-span-1">
          <div className="flex items-center gap-1.5 text-[13px] font-medium text-[#8F8F8F]">
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            Total runs
          </div>
          <div className="mt-1 text-[24px] font-semibold tabular-nums text-[#F5F5F5]">
            {loading ? '—' : totalRuns}
          </div>
        </div>
      </div>

      <div className="mt-3 rounded-2xl border border-[#303030] bg-[#141414]">
        <div className="flex items-center justify-between border-b border-[#303030] px-4 py-3">
          <h3 className="text-[15px] font-semibold text-[#F5F5F5]">
            Scheduled items
          </h3>
          <span className="text-[13px] tabular-nums text-[#8F8F8F]">
            {items.length}
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 px-4 py-8 text-[14px] text-[#A6A6A6]">
            <LoaderCircle
              className="h-4 w-4 animate-spin"
              aria-hidden="true"
            />
            Loading scheduled items…
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
            <ListChecks className="h-6 w-6 text-[#6E6E6E]" aria-hidden="true" />
            <h4 className="mt-2 text-[15px] font-semibold text-[#F5F5F5]">
              No scheduled items
            </h4>
            <p className="mt-1 max-w-md text-[14px] leading-relaxed text-[#A6A6A6]">
              Alarms, routines, and autonomous prompts you create in Schedule
              will appear here with their run history.
            </p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={openSchedule}
            >
              Open Schedule
            </Button>
          </div>
        ) : (
          <ul className="space-y-2 p-3">
            {items.map((item) => {
              const nextLabel = formatWhen(item.next_run_at || item.run_at);
              const busy = triggeringId !== null;
              return (
                <li
                  key={item.id}
                  className="flex flex-col gap-2 rounded-xl border border-[#303030] bg-[#1C1C1C] p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[15px] font-semibold text-[#F5F5F5]">
                        {item.name}
                      </span>
                      <Badge tone="neutral">
                        {KIND_LABELS[item.kind] ?? formatDaemonState(item.kind)}
                      </Badge>
                      <Badge tone={itemStatusTone(item.status)}>
                        {formatDaemonState(item.status)}
                      </Badge>
                    </div>
                    {(item.description || item.prompt) && (
                      <p className="mt-1 break-words text-[14px] leading-relaxed text-[#A6A6A6]">
                        {item.description || item.prompt}
                      </p>
                    )}
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] text-[#6E6E6E]">
                      {item.schedule_expr && (
                        <span className="font-mono">{item.schedule_expr}</span>
                      )}
                      {nextLabel && <span>Next: {nextLabel}</span>}
                      {typeof item.run_count === 'number' && (
                        <span>
                          {item.run_count} run{item.run_count === 1 ? '' : 's'}
                        </span>
                      )}
                    </p>
                  </div>

                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() => void handleTrigger(item)}
                    aria-label={`Run ${item.name} now`}
                    className="shrink-0 self-start sm:self-center"
                  >
                    {triggeringId === item.id ? (
                      <LoaderCircle
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Run now
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="mt-3 rounded-2xl border border-[#303030] bg-[#141414]">
        <div className="flex items-center justify-between border-b border-[#303030] px-4 py-3">
          <h3 className="text-[15px] font-semibold text-[#F5F5F5]">
            Recent runs
          </h3>
          <span className="text-[13px] tabular-nums text-[#8F8F8F]">
            {runs.length}
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 px-4 py-8 text-[14px] text-[#A6A6A6]">
            <LoaderCircle
              className="h-4 w-4 animate-spin"
              aria-hidden="true"
            />
            Loading run history…
          </div>
        ) : runs.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <History className="mx-auto h-6 w-6 text-[#6E6E6E]" aria-hidden="true" />
            <h4 className="mt-2 text-[15px] font-semibold text-[#F5F5F5]">
              No scheduler runs yet
            </h4>
            <p className="mt-1 text-[14px] leading-relaxed text-[#A6A6A6]">
              Trigger a scheduled item to see its result here.
            </p>
          </div>
        ) : (
          <ul className="space-y-2 p-3">
            {runs.map((run) => {
              const detail =
                run.error_message || run.defer_reason || run.output_summary;
              return (
                <li
                  key={run.id}
                  className="rounded-xl border border-[#303030] bg-[#1C1C1C] p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="truncate text-[15px] font-semibold text-[#F5F5F5]">
                        {run.item_name || run.item_id}
                      </span>
                      <Badge tone={runStatusTone(run.status)}>
                        {formatDaemonState(run.status)}
                      </Badge>
                    </div>
                    <span className="text-[13px] tabular-nums text-[#6E6E6E]">
                      {formatWhen(run.executed_at)}
                    </span>
                  </div>
                  {detail && (
                    <p className="mt-1 break-words text-[14px] leading-relaxed text-[#A6A6A6]">
                      {detail}
                    </p>
                  )}
                  <p className="mt-1 text-[13px] text-[#6E6E6E]">
                    {KIND_LABELS[run.kind] ?? formatDaemonState(run.kind)} ·{' '}
                    {run.duration_ms} ms
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
};
