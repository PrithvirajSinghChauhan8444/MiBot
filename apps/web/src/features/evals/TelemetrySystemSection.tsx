import React from 'react';
import {
  Activity,
  Cpu,
  HardDrive,
  Layers,
  Server,
} from 'lucide-react';
import type { EvalSystemMetrics } from '../../types/evals';
import { formatTelemetryNumber, formatUptime } from './telemetryMetrics';

interface TelemetrySystemSectionProps {
  system: EvalSystemMetrics | null;
}

export const TelemetrySystemSection: React.FC<TelemetrySystemSectionProps> = ({
  system,
}) => {
  if (!system) {
    return (
      <section className="me2-monitor-section">
        <div className="me2-monitor-section__head">
          <div>
            <h3 className="me2-evals-telemetry__section-title">
              <Server className="h-3.5 w-3.5" aria-hidden="true" />
              System health
            </h3>
            <p className="me2-monitor-section__desc">
              Runtime, queue, and service metrics are unavailable until the next backend sample.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const heapPercent =
    system.heapSysMb > 0
      ? Math.min(100, (system.heapAllocMb / system.heapSysMb) * 100)
      : 0;
  const daemonPercent =
    system.daemonsTotal > 0
      ? Math.round((system.daemonsActive / system.daemonsTotal) * 100)
      : 0;
  const queueTotal =
    system.queuePendingInteractive + system.queuePendingAutonomous;

  const runtimeCards = [
    {
      id: 'goroutines',
      label: 'Goroutines',
      value: formatTelemetryNumber(system.goroutines),
      detail: `${system.numCpu} CPU · ${system.goVersion.replace(/^go/, 'Go ')}`,
      Icon: Activity,
    },
    {
      id: 'heap',
      label: 'Heap alloc',
      value: `${system.heapAllocMb.toFixed(1)} MB`,
      detail: `${heapPercent.toFixed(0)}% of ${system.heapSysMb.toFixed(1)} MB sys`,
      Icon: Layers,
    },
    {
      id: 'rss',
      label: 'Process RSS',
      value: `${system.processRssMb.toFixed(1)} MB`,
      detail: `stack ${system.stackInuseMb.toFixed(2)} MB`,
      Icon: HardDrive,
    },
    {
      id: 'gc',
      label: 'GC pauses',
      value: formatTelemetryNumber(system.gcCount),
      detail: `last pause ${system.gcPauseMs.toFixed(2)} ms`,
      Icon: Cpu,
    },
  ];

  return (
    <section className="me2-monitor-section">
      <div className="me2-monitor-section__head">
        <div>
          <h3 className="me2-evals-telemetry__section-title">
            <Server className="h-3.5 w-3.5" aria-hidden="true" />
            System health
          </h3>
          <p className="me2-monitor-section__desc">
            Live Go runtime, queue pressure, and service state · uptime {formatUptime(system.uptimeSeconds)}
          </p>
        </div>
        <span className="me2-monitor-live-pill" data-active={system.activeTurns > 0}>
          <span className="me2-evals-status-dot" aria-hidden="true" />
          {system.activeTurns} active · {queueTotal} queued
        </span>
      </div>

      <div className="me2-monitor-kpi-grid">
        {runtimeCards.map(({ id, label, value, detail, Icon }) => (
          <article key={id} className="me2-monitor-kpi">
            <span className="me2-monitor-kpi__icon" aria-hidden="true">
              <Icon className="h-4 w-4" />
            </span>
            <div>
              <div className="me2-monitor-kpi__label">{label}</div>
              <div className="me2-monitor-kpi__value">{value}</div>
              <div className="me2-monitor-kpi__detail">{detail}</div>
            </div>
          </article>
        ))}
      </div>

      <div className="me2-monitor-system-grid">
        <article className="me2-monitor-meter-card">
          <div className="me2-monitor-meter-card__head">
            <span>Heap pressure</span>
            <strong>{system.heapAllocMb.toFixed(1)} / {system.heapSysMb.toFixed(1)} MB</strong>
          </div>
          <div className="me2-monitor-meter" aria-label="Heap pressure">
            <div
              className="me2-monitor-meter__fill"
              style={{ width: `${Math.max(2, heapPercent)}%` }}
            />
          </div>
          <div className="me2-monitor-meter-card__foot">
            <span>In use {system.heapInuseMb.toFixed(1)} MB</span>
            <span>{system.gcCount} collections</span>
          </div>
        </article>

        <article className="me2-monitor-meter-card">
          <div className="me2-monitor-meter-card__head">
            <span>Turn queue</span>
            <strong>{queueTotal} pending</strong>
          </div>
          <div className="me2-monitor-meter me2-monitor-meter--queue" aria-label="Turn queue depth">
            <div
              className="me2-monitor-meter__fill"
              style={{ width: `${Math.min(100, Math.max(0, queueTotal * 4))}%` }}
            />
          </div>
          <div className="me2-monitor-meter-card__foot">
            <span>interactive {system.queuePendingInteractive} · auto {system.queuePendingAutonomous}</span>
            <span>{system.queueRejectedTotal} rejected</span>
          </div>
        </article>

        <article className="me2-monitor-meter-card">
          <div className="me2-monitor-meter-card__head">
            <span>Managed services</span>
            <strong>{system.daemonsActive}/{system.daemonsTotal} active</strong>
          </div>
          <div className="me2-monitor-meter" aria-label="Active services">
            <div
              className="me2-monitor-meter__fill me2-monitor-meter__fill--emerald"
              style={{ width: `${Math.max(2, daemonPercent)}%` }}
            />
          </div>
          <div className="me2-monitor-meter-card__foot">
            <span>telemetry {system.telemetryDir ? 'writing' : 'disabled'}</span>
            <span>{daemonPercent}% healthy</span>
          </div>
        </article>
      </div>

      {system.daemons.length > 0 && (
        <div className="me2-monitor-services" aria-label="Service health">
          {system.daemons.map((daemon) => (
            <span
              key={daemon.name}
              className="me2-monitor-service"
              data-active={daemon.active}
              title={daemon.detail}
            >
              <span className="me2-monitor-service__dot" aria-hidden="true" />
              <span className="me2-monitor-service__name">{daemon.name}</span>
              <span className="me2-monitor-service__state">{daemon.state}</span>
            </span>
          ))}
        </div>
      )}
    </section>
  );
};
