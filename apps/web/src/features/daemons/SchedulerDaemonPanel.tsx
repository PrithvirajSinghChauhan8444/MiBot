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

function itemStatusTone(
  status: string
): 'emerald' | 'amber' | 'neutral' | 'rose' {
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

function runStatusTone(
  status: string
): 'emerald' | 'amber' | 'neutral' | 'rose' {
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
    <section className="me2-daemons-panel-scroll me2-scroll">
      <div className="me2-daemons-panel-head">
        <div>
          <h2 className="me2-daemons-panel-title">Scheduler activity</h2>
          <p className="me2-daemons-panel-desc">
            Everything the scheduler daemon is watching: alarms, routines,
            autonomous prompts, and recent runs. Run items now or manage them
            in Schedule.
          </p>
        </div>
        <div className="me2-daemons-panel-actions">
          <button
            type="button"
            className="me2-tools-btn me2-tools-btn--secondary me2-tools-btn--sm"
            onClick={openSchedule}
            aria-label="Open Schedule"
          >
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            Open Schedule
          </button>
          <button
            type="button"
            className="me2-tools-btn me2-tools-btn--secondary me2-tools-btn--sm"
            onClick={handleRefresh}
            disabled={refreshing || loading}
            aria-label="Refresh scheduler activity"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="me2-daemons-alert">
          <span className="me2-daemons-alert__body">
            <TriangleAlert
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            {error}
          </span>
          <button
            type="button"
            onClick={handleRefresh}
            className="me2-daemons-alert__retry"
          >
            Retry
          </button>
        </div>
      )}

      <div className="me2-daemons-kpis">
        <div className="me2-tools-panel me2-daemons-kpi">
          <span
            className="me2-daemons-kpi__icon me2-daemons-kpi__icon--accent"
            aria-hidden="true"
          >
            <ListChecks className="h-4 w-4" />
          </span>
          <div className="me2-daemons-kpi__body">
            <div className="me2-daemons-kpi__label">Scheduled items</div>
            <div className="me2-daemons-kpi__value">
              {loading ? '—' : items.length}
            </div>
          </div>
        </div>
        <div className="me2-tools-panel me2-daemons-kpi">
          <span
            className="me2-daemons-kpi__icon me2-daemons-kpi__icon--safe"
            aria-hidden="true"
          >
            <CalendarClock className="h-4 w-4" />
          </span>
          <div className="me2-daemons-kpi__body">
            <div className="me2-daemons-kpi__label">Active</div>
            <div className="me2-daemons-kpi__value">
              {loading ? '—' : activeItems}
            </div>
          </div>
        </div>
        <div className="me2-tools-panel me2-daemons-kpi">
          <span className="me2-daemons-kpi__icon" aria-hidden="true">
            <History className="h-4 w-4" />
          </span>
          <div className="me2-daemons-kpi__body">
            <div className="me2-daemons-kpi__label">Total runs</div>
            <div className="me2-daemons-kpi__value">
              {loading ? '—' : totalRuns}
            </div>
          </div>
        </div>
      </div>

      <section className="me2-tools-panel me2-daemons-panel">
        <div className="me2-daemons-panel__header">
          <h3 className="me2-daemons-panel__title">Scheduled items</h3>
          <span className="me2-tools-tag me2-tools-tag--neutral">
            {items.length}
          </span>
        </div>

        {loading ? (
          <div className="me2-daemons-empty">
            <LoaderCircle
              className="h-4 w-4 animate-spin text-[var(--tools-ink-muted)]"
              aria-hidden="true"
            />
            <p className="me2-daemons-empty__title">
              Loading scheduled items…
            </p>
          </div>
        ) : items.length === 0 ? (
          <div className="me2-daemons-empty">
            <span className="me2-daemons-empty__icon" aria-hidden="true">
              <ListChecks className="h-5 w-5" />
            </span>
            <h4 className="me2-daemons-empty__title">No scheduled items</h4>
            <p className="me2-daemons-empty__desc">
              Alarms, routines, and autonomous prompts you create in Schedule
              will appear here with their run history.
            </p>
            <button
              type="button"
              className="me2-tools-btn me2-tools-btn--secondary me2-tools-btn--sm me2-daemons-empty__action"
              onClick={openSchedule}
            >
              Open Schedule
            </button>
          </div>
        ) : (
          <div className="me2-daemons-panel__body">
            <ul className="me2-daemons-item-list">
              {items.map((item) => {
                const nextLabel = formatWhen(item.next_run_at || item.run_at);
                const busy = triggeringId !== null;
                return (
                  <li key={item.id} className="me2-daemons-item">
                    <div className="me2-daemons-item__body">
                      <div className="me2-daemons-item__title-line">
                        <span className="me2-daemons-item__name">
                          {item.name}
                        </span>
                        <span className="me2-tools-tag me2-tools-tag--neutral">
                          {KIND_LABELS[item.kind] ??
                            formatDaemonState(item.kind)}
                        </span>
                        <span
                          className={`me2-tools-tag me2-tools-tag--${itemStatusTone(
                            item.status
                          )}`}
                        >
                          {formatDaemonState(item.status)}
                        </span>
                      </div>
                      {(item.description || item.prompt) && (
                        <p className="me2-daemons-item__desc">
                          {item.description || item.prompt}
                        </p>
                      )}
                      <p className="me2-daemons-item__meta">
                        {item.schedule_expr && (
                          <span className="me2-daemons-item__meta-mono">
                            {item.schedule_expr}
                          </span>
                        )}
                        {nextLabel && <span>Next: {nextLabel}</span>}
                        {typeof item.run_count === 'number' && (
                          <span>
                            {item.run_count} run
                            {item.run_count === 1 ? '' : 's'}
                          </span>
                        )}
                      </p>
                    </div>

                    <button
                      type="button"
                      className="me2-tools-btn me2-tools-btn--secondary me2-tools-btn--sm me2-daemons-item__action"
                      disabled={busy}
                      onClick={() => void handleTrigger(item)}
                      aria-label={`Run ${item.name} now`}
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
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      <section className="me2-tools-panel me2-daemons-panel">
        <div className="me2-daemons-panel__header">
          <h3 className="me2-daemons-panel__title">Recent runs</h3>
          <span className="me2-tools-tag me2-tools-tag--neutral">
            {runs.length}
          </span>
        </div>

        {loading ? (
          <div className="me2-daemons-empty">
            <LoaderCircle
              className="h-4 w-4 animate-spin text-[var(--tools-ink-muted)]"
              aria-hidden="true"
            />
            <p className="me2-daemons-empty__title">Loading run history…</p>
          </div>
        ) : runs.length === 0 ? (
          <div className="me2-daemons-empty">
            <span className="me2-daemons-empty__icon" aria-hidden="true">
              <History className="h-5 w-5" />
            </span>
            <h4 className="me2-daemons-empty__title">
              No scheduler runs yet
            </h4>
            <p className="me2-daemons-empty__desc">
              Trigger a scheduled item to see its result here.
            </p>
          </div>
        ) : (
          <div className="me2-daemons-panel__body">
            <ul className="me2-daemons-run-list">
              {runs.map((run) => {
                const detail =
                  run.error_message || run.defer_reason || run.output_summary;
                return (
                  <li key={run.id} className="me2-daemons-run">
                    <div className="me2-daemons-run__head">
                      <div className="me2-daemons-run__identity">
                        <span className="me2-daemons-run__name">
                          {run.item_name || run.item_id}
                        </span>
                        <span
                          className={`me2-tools-tag me2-tools-tag--${runStatusTone(
                            run.status
                          )}`}
                        >
                          {formatDaemonState(run.status)}
                        </span>
                      </div>
                      <span className="me2-daemons-run__time">
                        {formatWhen(run.executed_at)}
                      </span>
                    </div>
                    {detail && (
                      <p className="me2-daemons-run__detail">{detail}</p>
                    )}
                    <p className="me2-daemons-run__meta">
                      {KIND_LABELS[run.kind] ?? formatDaemonState(run.kind)} ·{' '}
                      {run.duration_ms} ms
                    </p>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>
    </section>
  );
};
