import React from 'react';
import { Maximize2, MessageSquare, Plus, X } from 'lucide-react';
import { Me2Emblem } from '../../components/ui/Me2Emblem';
import { MascotCharacter } from '../../components/mascot/MascotCharacter';
import { resolveAgentMascotDesign } from '../../components/mascot/mascotPresets';
import { WELCOME_STARTERS } from '../../data/mockRoutines';
import { useWorkspace } from '../../state/WorkspaceContext';
import { CommandComposer } from './CommandComposer';
import { ConversationThread } from './ConversationThread';

export const RightChatPanel: React.FC = () => {
  const {
    config,
    activeSession,
    setActiveRoute,
    setHistoryMode,
    historyMode,
    submitPrompt,
    clearActiveSession,
    floatingChatOpen: open,
    setFloatingChatOpen: setOpen,
  } = useWorkspace();
  const plannerMascot = resolveAgentMascotDesign(config.agentAppearance, 'manager');

  const handleOpenFullChat = () => {
    if (historyMode === 'expanded') {
      setHistoryMode('compact');
    }
    setOpen(false);
    setActiveRoute('home');
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Open Me2 Chat"
        aria-label="Open Me2 Chat"
        className="me2-surface me2-animate-popover group absolute right-4 bottom-4 z-40 inline-flex items-center gap-2 rounded-full border py-2 pr-3.5 pl-2.5 text-xs font-semibold text-ink transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--route-accent-border)] active:scale-[0.97] sm:right-6 sm:bottom-5 cursor-pointer"
      >
        <span className="relative flex h-6 w-6 items-center justify-center rounded-full bg-[var(--route-accent)] text-white shadow-[0_2px_6px_rgba(var(--route-accent-rgb),0.35)]">
          <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
          <span
            className="me2-sparkle-pulse absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full border border-surface bg-amber-dot"
            aria-hidden="true"
          />
        </span>
        <span>Ask Me2</span>
      </button>
    );
  }

  return (
    <aside
      aria-label="Me2 Assistant floating chat"
      className="me2-surface-popover me2-animate-popover absolute right-4 bottom-4 z-40 flex h-[min(520px,calc(100%-2rem))] w-[min(360px,calc(100%-2rem))] flex-col overflow-hidden rounded-[22px] border sm:right-6 sm:bottom-5"
    >
 {/* Floating Chat Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line bg-surface-elevated/70 backdrop-blur-md px-4 py-3 ">
        <div className="flex min-w-0 items-center gap-2">
          <Me2Emblem variant="mark" className="h-5 w-5 shrink-0" />
          <span className="truncate text-xs font-bold text-ink">
 {activeSession ? activeSession.title : 'Me2 Assistant'}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
 {activeSession && (
            <button
              type="button"
              onClick={clearActiveSession}
              title="New chat in panel"
              aria-label="New chat in panel"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-secondary transition-colors hover:bg-[var(--route-accent-soft)] hover:text-[var(--route-accent)] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenFullChat}
            title="Expand to full Home chat"
            aria-label="Expand to full Home chat"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-secondary transition-colors hover:bg-[var(--route-accent-soft)] hover:text-[var(--route-accent)] cursor-pointer"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            title="Minimize chat"
            aria-label="Minimize chat"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-secondary transition-colors hover:bg-surface-inset hover:text-ink cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

 {/* Chat Body */}
      <div className="flex min-h-0 flex-1 flex-col">
 {activeSession ? (
          <ConversationThread session={activeSession} compact />
        ) : (
          <div className="me2-scroll flex min-h-0 flex-1 flex-col justify-center overflow-y-auto px-4 py-5">
            <div className="text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--route-accent-soft)]">
                <MascotCharacter
                  variant={plannerMascot.shape}
                  color={plannerMascot.color}
                  eyes={plannerMascot.eyes}
                  className="h-11 w-11"
                />
              </div>
              <h3 className="mt-2.5 text-sm font-bold text-ink">
                Ask Me2 from here
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                Keep working on this tab while chatting with your assistant.
              </p>
            </div>

            <div className="mt-4 space-y-2">
 {WELCOME_STARTERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => submitPrompt(item.prompt, item.helper)}
                  className="me2-interactive-row w-full rounded-2xl border border-line bg-surface-card/85 p-2.5 text-left transition-all hover:border-[var(--route-accent-border)] hover:bg-surface-elevated cursor-pointer"
                >
                  <div className="text-xs font-semibold text-ink">
 {item.title}
                  </div>
                  <div className="mt-0.5 line-clamp-1 text-[14px] text-ink-muted">
 {item.description}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

 {/* Compact Composer */}
      <div className="shrink-0 border-t border-line bg-surface-elevated/70 backdrop-blur-md ">
        <CommandComposer compact />
      </div>
    </aside>
  );
};
