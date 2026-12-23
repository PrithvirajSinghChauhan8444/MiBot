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
          ? 'border-[#4A4A4A] bg-[#161616] shadow-[0_1px_3px_rgba(18,21,28,0.04)]'
          : 'border-transparent bg-[#181818] hover:border-[#333333] hover:bg-[#181818]'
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
              : 'border-[#4A4A4A] bg-[#181818] hover:border-[#767676]'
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
            <span className="truncate text-[17px] font-semibold text-[#F5F5F5]">
 {session.title}
            </span>
 {session.pinned && (
              <Pin className="h-3 w-3 shrink-0 text-[#A2A2A2]" aria-hidden="true" />
            )}
          </div>

          <p className="mt-0.5 line-clamp-1 text-[15px] text-[#C4C4C4]">
 {session.preview}
          </p>

 {session.previewCard && (
            <div
              className="mt-2.5 rounded-xl border border-[#383838] bg-[#1C1C1C] p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[15px] font-semibold text-[#F5F5F5]">
 {session.previewCard.title}
                </span>
                <span className="shrink-0 rounded-full bg-[#1D1D1D] px-2 py-0.5 text-[13px] font-medium text-[#F5F5F5]">
 {session.previewCard.tag}
                </span>
              </div>
              <p className="mt-1 line-clamp-1 text-[14px] text-[#C4C4C4]">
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
                <span className="inline-flex items-center gap-1 rounded-full bg-[#2A2011] px-2 py-0.5 text-[13px] font-medium text-[#F0B860]">
                  <ShieldAlert className="h-2.5 w-2.5" aria-hidden="true" />
                  1-click OK
                </span>
              )}
            </div>
            <span className="shrink-0 text-[14px] tabular-nums text-[#A2A2A2]">
 {session.updatedAtLabel}
            </span>
          </div>
        </button>
      </div>
    </div>
  );
};
