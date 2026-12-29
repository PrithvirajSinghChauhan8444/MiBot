import React, { useCallback, useEffect, useState } from 'react';
import {
  Cpu,
  LoaderCircle,
  RefreshCw,
  Server,
  TriangleAlert,
} from 'lucide-react';
import { USE_MOCKS } from '../../api/client';
import { controlDaemon, listDaemons } from '../../api/daemons';
import type { DaemonAction, DaemonInfo } from '../../types/daemons';
import '../../styles/workspaceToolsTheme.css';
import './daemonsTheme.css';
import { DaemonDetailView } from './DaemonDetailView';
import { DaemonRow } from './DaemonRow';
import { sortDaemons } from './daemonPresentation';

const AUTO_REFRESH_MS = 5000;

function formatUpdatedAt(date: Date | null): string | null {
  if (!date) return null;
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export const DaemonsView: React.FC = () => {
  const [daemons, setDaemons] = useState<DaemonInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pendingName, setPendingName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [selectedName, setSelectedName] = useState<string | null>(null);

  const refresh = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const list = await listDaemons();
      setDaemons(sortDaemons(list));
      setError(null);
      setLastUpdated(new Date());
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : 'Failed to load daemons');
      }
    } finally {
      setLoading(false);
      if (!silent) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (USE_MOCKS) return;
    const timer = window.setInterval(() => {
      void refresh(true);
    }, AUTO_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    if (!selectedName || loading) return;
    if (!daemons.some((daemon) => daemon.name === selectedName)) {
      setSelectedName(null);
    }
  }, [daemons, selectedName, loading]);

  const handleAction = async (name: string, action: DaemonAction) => {
    setPendingName(name);
    setError(null);
    try {
      const list = await controlDaemon(name, action);
      setDaemons(sortDaemons(list));
      setLastUpdated(new Date());
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Failed to ${action} ${name}`
      );
      void refresh(true);
    } finally {
      setPendingName(null);
    }
  };

  const selectedDaemon = selectedName
    ? daemons.find((daemon) => daemon.name === selectedName) ?? null
    : null;
  const activeCount = daemons.filter((daemon) => daemon.active).length;
  const updatedLabel = formatUpdatedAt(lastUpdated);

  return (
    <section className="me2-tools-page me2-daemons-page flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <div className="me2-tools-page__inner me2-daemons-page__inner">
        {selectedDaemon ? (
          <DaemonDetailView
            daemon={selectedDaemon}
            pending={pendingName === selectedDaemon.name}
            disabled={pendingName !== null && pendingName !== selectedDaemon.name}
            error={error}
            onAction={(action) =>
              void handleAction(selectedDaemon.name, action)
            }
            onBack={() => {
              setError(null);
              setSelectedName(null);
            }}
            onRetry={() => void refresh()}
          />
        ) : (
          <>
            <header className="me2-tools-header me2-animate-stagger">
              <div className="me2-tools-header__lead">
                <span className="me2-tools-mark" aria-hidden="true">
                  <Cpu className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h1 className="me2-tools-title">Daemons</h1>
                  <p className="me2-tools-subtitle">
                    Open a daemon to interact with it — read the Gmail
                    watcher&apos;s private triage chat, inspect scheduler runs,
                    or manage a service. New daemons appear automatically.
                  </p>
                </div>
              </div>
              <div className="me2-tools-header__actions">
                <span
                  className={`me2-tools-chip me2-tools-chip--${
                    !error && activeCount > 0 ? 'safe' : 'neutral'
                  }`}
                >
                  {!error && activeCount > 0 && (
                    <span className="me2-tools-chip__dot" aria-hidden="true" />
                  )}
                  {loading
                    ? 'Checking…'
                    : `${activeCount}/${daemons.length} active`}
                </span>
                <button
                  type="button"
                  className="me2-tools-btn me2-tools-btn--secondary me2-tools-btn--sm"
                  onClick={() => void refresh()}
                  disabled={refreshing}
                  aria-label="Refresh daemons"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${
                      refreshing ? 'animate-spin' : ''
                    }`}
                    aria-hidden="true"
                  />
                  Refresh
                </button>
              </div>
            </header>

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
                  onClick={() => void refresh()}
                  className="me2-daemons-alert__retry"
                >
                  Retry
                </button>
              </div>
            )}

            <div className="me2-daemons-toolbar">
              <span className="me2-daemons-toolbar__summary">
                {loading
                  ? 'Reading runtime status…'
                  : `${daemons.length} service${
                      daemons.length === 1 ? '' : 's'
                    } · ${activeCount} active`}
              </span>
              {updatedLabel && (
                <span className="me2-daemons-toolbar__updated">
                  Updated {updatedLabel}
                </span>
              )}
            </div>

            <div className="me2-daemons-list-scroll me2-scroll">
              {loading ? (
                <div className="me2-daemons-empty me2-daemons-empty--page">
                  <LoaderCircle
                    className="h-5 w-5 animate-spin text-[var(--tools-ink-muted)]"
                    aria-hidden="true"
                  />
                  <p className="me2-daemons-empty__title">
                    Reading runtime status…
                  </p>
                </div>
              ) : daemons.length === 0 ? (
                <div className="me2-daemons-empty me2-daemons-empty--page">
                  <span className="me2-daemons-empty__icon" aria-hidden="true">
                    <Server className="h-5 w-5" />
                  </span>
                  <h2 className="me2-daemons-empty__title">
                    No daemons reported
                  </h2>
                  <p className="me2-daemons-empty__desc">
                    Background services attached to the backend will show up
                    here as soon as they start.
                  </p>
                </div>
              ) : (
                <ul className="me2-daemons-list">
                  {daemons.map((daemon) => (
                    <li key={daemon.name}>
                      <DaemonRow
                        daemon={daemon}
                        onOpen={() => {
                          setError(null);
                          setSelectedName(daemon.name);
                        }}
                      />
                    </li>
                  ))}
                </ul>
              )}

              {USE_MOCKS && (
                <p className="me2-daemons-mock-note">
                  Showing sample daemon data because mock mode is enabled.
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
};
