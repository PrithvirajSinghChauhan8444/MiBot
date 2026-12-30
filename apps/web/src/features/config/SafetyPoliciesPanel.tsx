import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Check, Search } from 'lucide-react';
import { springOrInstant, SPRING_LAYOUT } from '../../lib/motion';
import { Switch } from '../../components/ui/Switch';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { RiskLevel } from '../../types/chat';
import type { SafetyMode } from '../../types/config';

const MODE_OPTIONS: {
  id: SafetyMode;
  title: string;
  shortTitle: string;
  desc: string;
}[] = [
  {
    id: 'supervised',
    title: 'Supervised (Recommended)',
    shortTitle: 'Supervised',
    desc: 'Reading and searching run instantly. Sending emails, moving files, or submitting forms pause for your 1-click OK.',
  },
  {
    id: 'read_only',
    title: 'Read-Only Safe Mode',
    shortTitle: 'Read-Only',
    desc: 'Me2 can look things up and draft summaries, but will never ask or attempt to alter files or send messages.',
  },
  {
    id: 'trusted',
    title: 'Auto-Safe Mode',
    shortTitle: 'Auto-Safe',
    desc: 'Low- and medium-risk everyday tidying runs smoothly while high-impact actions still require approval.',
  },
];

const RULES_PAGE_SIZE = 12;

export const SafetyPoliciesPanel: React.FC = () => {
  const { config, setSafetyMode, toggleSafetyRule } = useWorkspace();
  const prefersReducedMotion = useReducedMotion();
  const [searchQuery, setSearchQuery] = useState('');
  const [riskFilter, setRiskFilter] = useState<'ALL' | RiskLevel>('ALL');
  const [visibleCount, setVisibleCount] = useState(RULES_PAGE_SIZE);

  const filteredRules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return config.safetyRules.filter((rule) => {
      if (riskFilter !== 'ALL' && rule.risk !== riskFilter) return false;
      if (!q) return true;
      return (
        rule.toolKey.toLowerCase().includes(q) ||
        rule.actionLabel.toLowerCase().includes(q) ||
        rule.description.toLowerCase().includes(q)
      );
    });
  }, [config.safetyRules, riskFilter, searchQuery]);

  useEffect(() => {
    setVisibleCount(RULES_PAGE_SIZE);
  }, [searchQuery, riskFilter]);

  const visibleRules = filteredRules.slice(0, visibleCount);
  const remainingRules = filteredRules.length - visibleRules.length;

  const activeMode =
    MODE_OPTIONS.find((mode) => mode.id === config.safetyMode) ??
    MODE_OPTIONS[0];
  const hasActiveFilters = searchQuery.trim().length > 0 || riskFilter !== 'ALL';

  return (
    <div className="me2-config-stack">
      <section className="me2-tools-panel me2-config-safety-modes">
        <div className="me2-config-panel-head">
          <div>
            <div className="me2-config-title-row">
              <h2 className="me2-config-panel-title">
                Zero-trust approval mode
              </h2>
              <span className="me2-tools-tag me2-tools-tag--iris">
                Current · {activeMode.shortTitle}
              </span>
            </div>
            <p className="me2-config-panel-desc">
              Choose how independently Me2 can act.
            </p>
          </div>
        </div>

        <div
          className="me2-config-mode-grid"
          role="radiogroup"
          aria-label="Zero-trust approval mode"
        >
          {MODE_OPTIONS.map((mode) => {
            const active = config.safetyMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                role="radio"
                aria-checked={active}
                data-selected={active}
                onClick={() => setSafetyMode(mode.id)}
                className="me2-config-mode"
              >
                <span className="me2-config-mode__top">
                  <span className="me2-config-mode__title">
                    {mode.title}
                  </span>
                  <span className="me2-config-radio" aria-hidden="true">
                    {active && (
                      <Check
                        className="h-3 w-3 me2-check-pop"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                </span>
                <span className="me2-config-mode__desc">{mode.desc}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="me2-tools-panel me2-config-rules">
        <div className="me2-config-rules__head">
          <div>
            <div className="me2-config-title-row">
              <h2 className="me2-config-panel-title">
                Action-by-action approval rules
              </h2>
              <span className="me2-tools-tag me2-tools-tag--neutral tabular-nums">
                {filteredRules.length} / {config.safetyRules.length}
              </span>
            </div>
            <p className="me2-config-panel-desc">
              Actions that pause for your approval.
            </p>
          </div>

          <div className="me2-config-rules__controls">
            <div className="me2-config-search">
              <Search
                className="me2-config-search__icon"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter tools…"
                aria-label="Filter safety rules"
                className="me2-tools-input"
              />
            </div>

            <div
              className="me2-config-segmented"
              role="group"
              aria-label="Filter by risk level"
            >
              {(['ALL', 'HIGH', 'MEDIUM', 'LOW'] as const).map((tier) => {
                const active = riskFilter === tier;
                return (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setRiskFilter(tier)}
                    aria-pressed={active}
                    data-active={active}
                    className="me2-config-segment"
                  >
                    {active && (
                      <motion.span
                        layoutId="me2-safety-risk-pill"
                        aria-hidden="true"
                        className="me2-config-segment__pill"
                        transition={springOrInstant(
                          prefersReducedMotion,
                          SPRING_LAYOUT
                        )}
                      />
                    )}
                    <span className="me2-config-segment__label">
                      {tier === 'ALL' ? 'All' : tier}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {filteredRules.length === 0 ? (
          <div className="me2-tools-empty me2-config-rules__empty">
            <span className="me2-tools-empty__icon" aria-hidden="true">
              <Search className="h-4 w-4" />
            </span>
            <p className="me2-tools-empty__title">No matching rules</p>
            <p className="me2-tools-empty__desc">
              Try a different search term or risk tier.
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                className="me2-tools-btn me2-tools-btn--secondary me2-tools-btn--sm"
                onClick={() => {
                  setSearchQuery('');
                  setRiskFilter('ALL');
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <div className="me2-config-rules__list">
            {visibleRules.map((rule) => {
              const riskClass =
                rule.risk === 'HIGH'
                  ? 'me2-tools-tag--rose'
                  : rule.risk === 'MEDIUM'
                    ? 'me2-tools-tag--amber'
                    : 'me2-tools-tag--emerald';
              return (
                <div key={rule.id} className="me2-config-rule">
                  <div className="me2-config-rule__body">
                    <div className="me2-config-rule__title-row">
                      <span className="me2-config-rule__action">
                        {rule.actionLabel}
                      </span>
                      <span className={`me2-tools-tag ${riskClass}`}>
                        {rule.risk}
                      </span>
                      <span className="me2-config-rule__key me2-mono">
                        {rule.toolKey}
                      </span>
                    </div>
                    <p className="me2-config-rule__desc">{rule.description}</p>
                  </div>

                  <div className="me2-config-rule__control">
                    <span className="me2-config-rule__state">
                      {rule.requireApproval ? 'Ask first' : 'Instant'}
                    </span>
                    <Switch
                      checked={rule.requireApproval}
                      onChange={() => toggleSafetyRule(rule.id)}
                      label={`Require approval for ${rule.actionLabel}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {remainingRules > 0 && (
          <div className="me2-config-rules__more">
            <span className="me2-config-rules__count">
              Showing {visibleRules.length} of {filteredRules.length}
            </span>
            <button
              type="button"
              className="me2-tools-btn me2-tools-btn--secondary me2-tools-btn--sm"
              onClick={() =>
                setVisibleCount((prev) => prev + RULES_PAGE_SIZE)
              }
            >
              Show {Math.min(RULES_PAGE_SIZE, remainingRules)} more
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
