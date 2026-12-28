import React from 'react';
import { Check, Pin, ShieldAlert } from 'lucide-react';
import { HelperAvatar } from '../../components/ui/HelperAvatar';
import type { ChatSession } from '../../types/chat';

interface CompactSessionItemProps {
  session: ChatSession;
  isActive: boolean;
  isChecked: boolean;
  onSelect: () => void;
  onToggleCheck: () => void;
}

export const CompactSessionItem: React.FC<CompactSessionItemProps> = ({
  session,
  isActive,
  isChecked,
  onSelect,
  onToggleCheck,
}) => {
  return (
    <div
      className={`group rounded-2xl border p-3 transition-colors duration-150 ${
        isActive
          ? 'border-line-strong bg-surface-card shadow-[0_1px_3px_rgba(18,21,28,0.04)]'
          : 'border-transparent bg-surface hover:border-line hover:bg-surface'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <button
          type="button"
          role="checkbox"
          aria-checked={isChecked}
          aria-label={`Select ${session.title}`}
          onClick={(e) => {
            e.stopPropagation();
            onToggleCheck();
          }}
          className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border transition-colors cursor-pointer ${
            isChecked
              ? 'border-[var(--route-accent)] bg-[var(--route-accent)] text-white'
              : 'border-line-strong bg-surface hover:border-line-focus'
          }`}
        >
 {isChecked && <Check className="h-3 w-3" strokeWidth={2.5} />}
        </button>

        <button
          type="button"
          onClick={onSelect}
          className="min-w-0 flex-1 text-left cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-[17px] font-semibold text-ink">
 {session.title}
            </span>
 {session.pinned && (
              <Pin className="h-3 w-3 shrink-0 text-ink-muted" aria-hidden="true" />
            )}
          </div>

          <p className="mt-0.5 line-clamp-1 text-[15px] text-ink-secondary">
 {session.preview}
          </p>

 {session.previewCard && (
            <div
              className="mt-2.5 rounded-xl border border-line bg-surface-elevated p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[15px] font-semibold text-ink">
 {session.previewCard.title}
                </span>
                <span className="shrink-0 rounded-full bg-surface-elevated px-2 py-0.5 text-[13px] font-medium text-ink">
 {session.previewCard.tag}
                </span>
              </div>
              <p className="mt-1 line-clamp-1 text-[14px] text-ink-secondary">
 {session.previewCard.subtitle}
              </p>
            </div>
          )}

          <div className="mt-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <div className="flex -space-x-1.5">
 {session.helpers.slice(0, 3).map((h) => (
                  <HelperAvatar key={h} helperId={h} size="xs" />
                ))}
              </div>
 {session.status === 'needs_approval' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-soft px-2 py-0.5 text-[13px] font-medium text-amber-ink">
                  <ShieldAlert className="h-2.5 w-2.5" aria-hidden="true" />
                  1-click OK
                </span>
              )}
            </div>
            <span className="shrink-0 text-[14px] tabular-nums text-ink-muted">
 {session.updatedAtLabel}
            </span>
          </div>
        </button>
      </div>
    </div>
  );
};
