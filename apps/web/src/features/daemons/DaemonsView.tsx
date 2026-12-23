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
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import type { DaemonAction, DaemonInfo } from '../../types/daemons';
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
        setError(
          err instanceof Error ? err.message : 'Failed to load daemons'
        );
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
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden px-4 py-5 sm:px-6 lg:px-8">
      <div className="mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col">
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
            <header className="flex shrink-0 flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.14em] text-[#8F8F8F]">
                  <Cpu
                    className="h-3.5 w-3.5 text-[var(--route-accent)]"
                    aria-hidden="true"
                  />
                  Background runtime
                </div>
                <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[#F5F5F5] sm:text-[28px]">
                  Daemons
                </h1>
                <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[#A6A6A6]">
                  Open a daemon to interact with it — read the Gmail watcher&apos;s
                  private triage chat, inspect scheduler runs, or manage a
                  service. New daemons appear here automatically.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={error ? 'rose' : 'emerald'}>
                  {loading
                    ? 'Checking…'
                    : `${activeCount}/${daemons.length} active`}
                </Badge>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void refresh()}
                  disabled={refreshing}
                  aria-label="Refresh daemons"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  Refresh
                </Button>
              </div>
            </header>

            {error && (
              <div
                role="alert"
                className="mt-4 flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#4A2320] bg-[#1A0F0E] px-4 py-3 text-[14px] text-[#FFB4AC]"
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
                  onClick={() => void refresh()}
                  className="rounded-lg px-2 py-1 text-[13px] font-medium text-[#FFD0CA] transition-colors hover:bg-[#2A1715] cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}

            <div className="mt-4 flex shrink-0 items-center justify-between gap-3 border-b border-[#303030] pb-3">
              <span className="text-[15px] text-[#A6A6A6]">
                {loading
                  ? 'Reading runtime status…'
                  : `${daemons.length} service${daemons.length === 1 ? '' : 's'} · ${activeCount} active`}
              </span>
              {updatedLabel && (
                <span className="text-[13px] tabular-nums text-[#6E6E6E]">
                  Updated {updatedLabel}
                </span>
              )}
            </div>

            <div className="me2-scroll mt-4 min-h-0 flex-1 overflow-y-auto pr-1 pb-2">
              {loading ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-[#303030] bg-[#141414] px-4 py-12 text-center">
                  <LoaderCircle
                    className="h-5 w-5 animate-spin text-[#A6A6A6]"
                    aria-hidden="true"
                  />
                  <p className="mt-2 text-[15px] text-[#A6A6A6]">
                    Reading runtime status…
                  </p>
                </div>
              ) : daemons.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-[#303030] bg-[#141414] px-4 py-12 text-center">
                  <Server
                    className="h-6 w-6 text-[#6E6E6E]"
                    aria-hidden="true"
                  />
                  <h2 className="mt-3 text-[15px] font-semibold text-[#F5F5F5]">
                    No daemons reported
                  </h2>
                  <p className="mt-1 max-w-sm text-[14px] leading-relaxed text-[#A6A6A6]">
                    Background services attached to the backend will show up
                    here as soon as they start.
                  </p>
                </div>
              ) : (
                <ul className="space-y-3">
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
                <p className="mt-4 text-[13px] text-[#6E6E6E]">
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
