import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { Switch } from '../../components/ui/Switch';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { RiskLevel } from '../../types/chat';
import type { SafetyMode } from '../../types/config';

const MODE_OPTIONS: { id: SafetyMode; title: string; desc: string }[] = [
  {
    id: 'supervised',
    title: 'Supervised (Recommended)',
    desc: 'Reading and searching run instantly. Sending emails, moving files, or submitting forms pause for your 1-click OK.',
  },
  {
    id: 'read_only',
    title: 'Read-Only Safe Mode',
    desc: 'Me2 can look things up and draft summaries, but will never ask or attempt to alter files or send messages.',
  },
  {
    id: 'trusted',
    title: 'Auto-Safe Mode',
    desc: 'Low- and medium-risk everyday tidying runs smoothly while high-impact actions still require approval.',
  },
];

export const SafetyPoliciesPanel: React.FC = () => {
  const { config, setSafetyMode, toggleSafetyRule } = useWorkspace();
  const [searchQuery, setSearchQuery] = useState('');
  const [riskFilter, setRiskFilter] = useState<'ALL' | RiskLevel>('ALL');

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

  return (
    <div className="space-y-5">
      <Card className="bg-white">
        <div className="flex items-center gap-2">
          <img
            src="/mascots/pip-safety.svg"
            alt=""
            aria-hidden="true"
            className="me2-pip-svg-breathe h-6 w-6 object-contain"
          />
          <h3 className="text-sm font-semibold text-[#12151C]">
            Zero-Trust Approval Mode
          </h3>
        </div>
        <p className="mt-1 text-xs text-[#545B68]">
          Choose how much independence Me2 has when taking actions on your computer.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-3">
          {MODE_OPTIONS.map((mode) => {
            const active = config.safetyMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setSafetyMode(mode.id)}
                className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[#14171F] bg-[#F8F9FB]'
                    : 'border-[#E5E8EE] bg-white hover:border-[#CFD5E0]'
                }`}
              >
                <div className="text-xs font-semibold text-[#12151C]">
                  {mode.title}
                </div>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#545B68]">
                  {mode.desc}
                </p>
              </button>
            );
          })}
        </div>
      </Card>

      <Card className="bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#12151C]">
              Action-by-Action Approval Rules ({filteredRules.length})
            </h3>
            <p className="mt-1 text-xs text-[#545B68]">
              Customize which actions pause for your confirmation before running.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#767D8A]" aria-hidden="true" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter tools…"
                aria-label="Filter safety rules"
                className="h-8 w-44 rounded-lg border border-[#E5E8EE] bg-[#F8F9FB] pl-8 pr-2.5 text-xs text-[#12151C] placeholder-[#767D8A] focus:border-[#14171F] focus:bg-white focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-1">
              {(['ALL', 'HIGH', 'MEDIUM', 'LOW'] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setRiskFilter(tier)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                    riskFilter === tier
                      ? 'bg-[#14171F] text-white'
                      : 'border border-[#E5E8EE] bg-white text-[#545B68] hover:text-[#12151C]'
                  }`}
                >
                  {tier === 'ALL' ? 'All' : tier}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-4 divide-y divide-[#F0F2F5]">
          {filteredRules.map((rule) => (
            <div
              key={rule.id}
              className="flex flex-wrap items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-[#12151C]">
                    {rule.actionLabel}
                  </span>
                  <Badge
                    tone={
                      rule.risk === 'HIGH'
                        ? 'rose'
                        : rule.risk === 'MEDIUM'
                        ? 'amber'
                        : 'emerald'
                    }
                  >
                    {rule.risk}
                  </Badge>
                  <span className="font-mono text-[11px] text-[#767D8A]">
                    {rule.toolKey}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#545B68]">{rule.description}</p>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <span className="text-[11px] font-medium text-[#767D8A]">
                  {rule.requireApproval ? 'Ask first' : 'Instant'}
                </span>
                <Switch
                  checked={rule.requireApproval}
                  onChange={() => toggleSafetyRule(rule.id)}
                  label={`Require approval for ${rule.actionLabel}`}
                />
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};
