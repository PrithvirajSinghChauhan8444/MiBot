import React from 'react';
import { HELPER_MAP } from '../../data/helpers';
import {
  resolveRouteHelperId,
  shouldShowFloatingChat,
} from '../../lib/routeAgents';
import { useWorkspace } from '../../state/WorkspaceContext';
import { HelperAvatar } from '../ui/HelperAvatar';

interface AskAgentTriggerProps {
  variant: 'dock' | 'mobile';
  onActivate?: () => void;
  onPointerEnter?: () => void;
}

export const AskAgentTrigger: React.FC<AskAgentTriggerProps> = ({
  variant,
  onActivate,
  onPointerEnter,
}) => {
  const {
    config,
    activeRoute,
    helpers,
    historyMode,
    floatingChatOpen,
    setFloatingChatOpen,
  } = useWorkspace();

  if (!shouldShowFloatingChat(activeRoute, historyMode)) {
    if (variant !== 'dock') return null;
    // Keep the desktop rail geometry stable across routes so activating the Ask
    // trigger never shifts the nav under the pointer mid-transition.
    return (
      <div
        className="me2-sidebar__ask-wrap me2-sidebar__ask-wrap--placeholder"
        aria-hidden="true"
      />
    );
  }

  const pageHelperId = resolveRouteHelperId(activeRoute);
  const pageHelper =
    helpers.find((h) => h.id === pageHelperId) ??
    HELPER_MAP[pageHelperId] ??
    HELPER_MAP.auto;
  const pageHelperName =
    config.agentAppearance.perHelper[pageHelperId]?.customName?.trim() ||
    pageHelper.name;

  const handleClick = () => {
    onActivate?.();
    setFloatingChatOpen(!floatingChatOpen);
  };

  const isDock = variant === 'dock';
  const button = (
    <button
      type="button"
      onClick={handleClick}
      aria-label={`Ask ${pageHelperName} — ${
        floatingChatOpen ? 'close' : 'open'
      } Me2 Chat`}
      aria-expanded={floatingChatOpen}
      className={
        isDock
          ? 'me2-sidebar__ask me2-sidebar__tip'
          : 'me2-mobile-ask me2-pressable relative inline-flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[var(--route-accent-border)] bg-surface-elevated hover:border-[var(--route-accent-border-strong)] hover:bg-surface cursor-pointer'
      }
    >
      <span
        className={
          isDock ? 'me2-sidebar__ask-avatar' : 'me2-mobile-ask-avatar'
        }
      >
        <HelperAvatar
          helperId={pageHelperId}
          size={isDock ? 'lg' : 'md'}
          bare
          showTitle={false}
        />
      </span>
      {isDock && (
        <span className="me2-sidebar__tooltip" aria-hidden="true">
          Ask {pageHelperName}
        </span>
      )}
    </button>
  );

  if (!isDock) {
    return button;
  }

  return (
    <div className="me2-sidebar__ask-wrap" onPointerEnter={onPointerEnter}>
      {button}
    </div>
  );
};
