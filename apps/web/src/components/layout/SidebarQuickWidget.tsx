import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  FileText,
  LoaderCircle,
  ShieldAlert,
} from 'lucide-react';
import { listDaemons } from '../../api/daemons';
import {
  formatDaemonName,
  formatDaemonState,
  getDaemonIcon,
  sortDaemons,
} from '../../features/daemons/daemonPresentation';
import { useWorkspace } from '../../state/WorkspaceContext';
import { getMessageApprovals, type ApprovalRequest } from '../../types/chat';
import type { DaemonInfo } from '../../types/daemons';

export type QuickWidgetRoute = 'schedule' | 'artifacts' | 'approvals' | 'daemons';

export function isQuickWidgetRoute(route: string): route is QuickWidgetRoute {
  return (
    route === 'schedule' ||
    route === 'artifacts' ||
    route === 'approvals' ||
    route === 'daemons'
  );
}

interface SidebarQuickWidgetProps {
  route: QuickWidgetRoute;
  state?: 'open' | 'closing';
  cachedDaemons: DaemonInfo[] | null;
  onCacheDaemons: (daemons: DaemonInfo[]) => void;
  onOpenRoute: (route: QuickWidgetRoute) => void;
}

const ScheduleQuickBody: React.FC<{ onOpen: () => void }> = ({ onOpen }) => {
  const { scheduleEvents, tasks, toggleTask } = useWorkspace();
  const topEvents = scheduleEvents.slice(0, 3);
  const openTasks = tasks.filter((t) => !t.completed).slice(0, 3);

  if (topEvents.length === 0 && openTasks.length === 0) {
    return (
      <div className="me2-sidebar__widget-empty">
        No upcoming events or open tasks.
      </div>
    );
  }

  return (
    <div className="me2-sidebar__widget-body">
      {topEvents.map((event) => (
        <button
          key={event.id}
          type="button"
          onClick={onOpen}
          className="me2-sidebar__widget-row"
        >
          <CalendarDays className="me2-sidebar__widget-row-icon" aria-hidden="true" />
          <span className="me2-sidebar__widget-row-copy">
            <span className="me2-sidebar__widget-row-title">{event.title}</span>
            <span className="me2-sidebar__widget-row-meta">
              {event.dayLabel} · {event.timeRange}
            </span>
          </span>
        </button>
      ))}

      {openTasks.map((task) => (
        <div key={task.id} className="me2-sidebar__widget-task">
          <button
            type="button"
            disabled={task.readOnly}
            onClick={() => {
              if (!task.readOnly) toggleTask(task.id);
            }}
            aria-label={`Mark "${task.title}" done`}
            className="me2-sidebar__widget-check"
          >
            {task.completed && (
              <Check className="me2-check-pop h-2.5 w-2.5" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={onOpen}
            className="me2-sidebar__widget-task-link"
          >
            <span className="me2-sidebar__widget-row-title">{task.title}</span>
            <span className="me2-sidebar__widget-row-meta">
              {task.dueLabel ?? task.due ?? task.listName}
            </span>
          </button>
        </div>
      ))}
    </div>
  );
};

const ArtifactsQuickBody: React.FC<{ onOpen: () => void }> = ({ onOpen }) => {
  const { artifacts, refreshArtifacts } = useWorkspace();
  const [loading, setLoading] = useState(artifacts.length === 0);

  useEffect(() => {
    let cancelled = false;
    void refreshArtifacts().finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [refreshArtifacts]);

  const recentArtifacts = artifacts.slice(0, 4);

  if (loading && recentArtifacts.length === 0) {
    return (
      <div className="me2-sidebar__widget-empty">
        <LoaderCircle className="mx-auto h-4 w-4 animate-spin" aria-hidden="true" />
      </div>
    );
  }

  if (recentArtifacts.length === 0) {
    return (
      <div className="me2-sidebar__widget-empty">
        No artifacts generated yet.
      </div>
    );
  }

  return (
    <div className="me2-sidebar__widget-body">
      {recentArtifacts.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={onOpen}
          className="me2-sidebar__widget-row"
        >
          <FileText className="me2-sidebar__widget-row-icon" aria-hidden="true" />
          <span className="me2-sidebar__widget-row-copy">
            <span className="me2-sidebar__widget-row-title">
              {item.filename || item.title}
            </span>
            <span className="me2-sidebar__widget-row-meta">
              {item.sizeLabel} · {item.createdAt}
            </span>
          </span>
          <span className="me2-sidebar__widget-pill">{item.kind}</span>
        </button>
      ))}
    </div>
  );
};

const NotificationsQuickBody: React.FC<{ onOpen: () => void }> = ({ onOpen }) => {
  const { notifications, sessions, markNotificationRead } = useWorkspace();

  const pendingApprovals: ApprovalRequest[] = [];
  for (const session of sessions) {
    for (const msg of session.messages) {
      for (const approval of getMessageApprovals(msg)) {
        if (approval.status === 'pending') {
          pendingApprovals.push(approval);
        }
      }
    }
  }

  const topApprovals = pendingApprovals.slice(0, 2);
  const topNotifications = notifications.slice(0, 4 - topApprovals.length);

  if (topApprovals.length === 0 && topNotifications.length === 0) {
    return (
      <div className="me2-sidebar__widget-empty">
        All caught up — no pending alerts.
      </div>
    );
  }

  return (
    <div className="me2-sidebar__widget-body">
      {topApprovals.map((approval) => (
        <button
          key={approval.id}
          type="button"
          onClick={onOpen}
          className="me2-sidebar__widget-row"
        >
          <ShieldAlert
            className="me2-sidebar__widget-row-icon me2-sidebar__widget-row-icon--warn"
            aria-hidden="true"
          />
          <span className="me2-sidebar__widget-row-copy">
            <span className="me2-sidebar__widget-row-title">
              {approval.actionTitle}
            </span>
            <span className="me2-sidebar__widget-row-meta">
              {approval.risk} risk · Needs approval
            </span>
          </span>
        </button>
      ))}

      {topNotifications.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => {
            if (item.unread) markNotificationRead(item.id);
            onOpen();
          }}
          className="me2-sidebar__widget-row"
        >
          <span
            className={`me2-sidebar__widget-dot ${
              item.unread ? 'me2-sidebar__widget-dot--active' : ''
            }`}
            aria-hidden="true"
          />
          <span className="me2-sidebar__widget-row-copy">
            <span className="me2-sidebar__widget-row-title">{item.title}</span>
            <span className="me2-sidebar__widget-row-meta">
              {item.timeAgo} · {item.description}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
};

const DaemonsQuickBody: React.FC<{
  daemons: DaemonInfo[] | null;
  loading: boolean;
  error: string | null;
  onOpen: () => void;
}> = ({ daemons, loading, error, onOpen }) => {
  if (loading && !daemons) {
    return (
      <div className="me2-sidebar__widget-empty">
        <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        <span>Checking services…</span>
      </div>
    );
  }

  if (error && !daemons) {
    return <div className="me2-sidebar__widget-empty">{error}</div>;
  }

  const ordered = sortDaemons(daemons ?? []).slice(0, 5);
  if (ordered.length === 0) {
    return (
      <div className="me2-sidebar__widget-empty">No services reported.</div>
    );
  }

  return (
    <div className="me2-sidebar__widget-body">
      {ordered.map((daemon) => {
        const Icon = getDaemonIcon(daemon.name);
        const stateText = formatDaemonState(daemon.state);
        return (
          <button
            key={daemon.name}
            type="button"
            onClick={onOpen}
            className="me2-sidebar__widget-row"
          >
            <Icon className="me2-sidebar__widget-row-icon" aria-hidden="true" />
            <span className="me2-sidebar__widget-row-copy">
              <span className="me2-sidebar__widget-row-title">
                {formatDaemonName(daemon.name)}
              </span>
              <span className="me2-sidebar__widget-row-meta">
                {daemon.detail || stateText}
              </span>
            </span>
            <span
              className={`me2-sidebar__widget-status ${
                daemon.active ? 'me2-sidebar__widget-status--live' : ''
              }`}
            >
              {stateText}
            </span>
          </button>
        );
      })}
    </div>
  );
};

export const SidebarQuickWidget: React.FC<SidebarQuickWidgetProps> = ({
  route,
  state = 'open',
  cachedDaemons,
  onCacheDaemons,
  onOpenRoute,
}) => {
  const {
    scheduleEvents,
    tasks,
    artifacts,
    pendingApprovalCount,
    unreadNotificationCount,
  } = useWorkspace();

  const [daemonError, setDaemonError] = useState<string | null>(null);
  const [daemonLoading, setDaemonLoading] = useState(false);
  const hasCachedDaemonsRef = useRef(cachedDaemons !== null);
  hasCachedDaemonsRef.current = cachedDaemons !== null;

  useEffect(() => {
    if (route !== 'daemons') return;
    let cancelled = false;
    setDaemonLoading(!hasCachedDaemonsRef.current);
    listDaemons()
      .then((list) => {
        if (cancelled) return;
        onCacheDaemons(sortDaemons(list));
        setDaemonError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setDaemonError(
          err instanceof Error ? err.message : 'Unable to load daemons'
        );
      })
      .finally(() => {
        if (!cancelled) setDaemonLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [route, onCacheDaemons]);

  const activeDaemons = (cachedDaemons ?? []).filter((d) => d.active).length;
  const openTasksCount = tasks.filter((t) => !t.completed).length;
  const alertTotal = pendingApprovalCount + unreadNotificationCount;

  const metaByRoute: Record<
    QuickWidgetRoute,
    { title: string; summary: string }
  > = {
    schedule: {
      title: 'Schedule',
      summary: `${scheduleEvents.length} events · ${openTasksCount} open`,
    },
    artifacts: {
      title: 'Artifacts',
      summary: `${artifacts.length} files`,
    },
    approvals: {
      title: 'Notifications',
      summary: alertTotal > 0 ? `${alertTotal} active` : 'All clear',
    },
    daemons: {
      title: 'Daemons',
      summary:
        cachedDaemons !== null
          ? `${activeDaemons}/${cachedDaemons.length} live`
          : 'Runtime',
    },
  };

  const { title, summary } = metaByRoute[route];

  return (
    <div
      className="me2-sidebar__flyout me2-sidebar__widget-flyout"
      data-state={state}
      role="region"
      aria-label={`${title} quick preview`}
    >
      <div className="me2-sidebar__widget-head">
        <div className="me2-sidebar__widget-head-copy">
          <span className="me2-sidebar__widget-title">{title}</span>
          <span className="me2-sidebar__widget-summary">{summary}</span>
        </div>
        <button
          type="button"
          onClick={() => onOpenRoute(route)}
          className="me2-sidebar__widget-open"
        >
          <span>Open</span>
          <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>

      {route === 'schedule' && (
        <ScheduleQuickBody onOpen={() => onOpenRoute('schedule')} />
      )}
      {route === 'artifacts' && (
        <ArtifactsQuickBody onOpen={() => onOpenRoute('artifacts')} />
      )}
      {route === 'approvals' && (
        <NotificationsQuickBody onOpen={() => onOpenRoute('approvals')} />
      )}
      {route === 'daemons' && (
        <DaemonsQuickBody
          daemons={cachedDaemons}
          loading={daemonLoading}
          error={daemonError}
          onOpen={() => onOpenRoute('daemons')}
        />
      )}
    </div>
  );
};
