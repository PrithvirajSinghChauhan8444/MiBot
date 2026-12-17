import React, { useState } from 'react';
import { HELPER_MAP } from '../../data/helpers';
import { useWorkspace } from '../../state/WorkspaceContext';
import { HelperAvatar } from '../../components/ui/HelperAvatar';

const PIP_COMPANION_SRC: Record<string, string> = {
  auto: '/mascots/pip-base.png',
  productivity: '/mascots/pip-productivity.png',
  research: '/mascots/pip-research.png',
  browser: '/mascots/pip-browser.png',
  system: '/mascots/pip-system.png',
  memory: '/mascots/pip-memory.png',
  curiosity: '/mascots/pip-base.png',
  summarizer: '/mascots/pip-research.png',
  config: '/mascots/pip-safety.svg',
};

interface SeatedCompanionProps {
  composerFocused?: boolean;
}

export const SeatedCompanion: React.FC<SeatedCompanionProps> = ({
  composerFocused = false,
}) => {
  const {
    config,
    selectedHelper,
    pendingApprovalCount,
    setActiveRoute,
    setConfigTab,
  } = useWorkspace();
  const [hovered, setHovered] = useState(false);

  const { agentAppearance } = config;
  if (!agentAppearance.showSeatedCompanion) return null;

  const targetHelperId = agentAppearance.followActiveHelper
    ? selectedHelper
    : 'auto';
  const helper = HELPER_MAP[targetHelperId] ?? HELPER_MAP.auto;
  const customName =
    agentAppearance.perHelper[targetHelperId]?.customName?.trim() ||
    helper.name;

  const activePack =
    agentAppearance.perHelper[targetHelperId]?.pack ??
    agentAppearance.globalPack;

  const renderCompanionGraphic = () => {
    if (activePack === 'me2_mascots') {
      if (targetHelperId === 'auto') {
        return (
          <>
            <video
              src="/mascots/pip-idle.webm"
              poster="/mascots/pip-base.png"
              autoPlay
              loop
              muted
              playsInline
              aria-hidden="true"
              className="h-[84px] w-[84px] object-contain drop-shadow-[0_5px_10px_rgba(18,21,28,0.10)] sm:h-[96px] sm:w-[96px] motion-reduce:hidden"
            />
            <img
              src="/mascots/pip-base.png"
              alt=""
              aria-hidden="true"
              className="hidden h-[84px] w-[84px] object-contain drop-shadow-[0_5px_10px_rgba(18,21,28,0.10)] sm:h-[96px] sm:w-[96px] motion-reduce:block"
            />
          </>
        );
      }

      return (
        <img
          src={PIP_COMPANION_SRC[targetHelperId] ?? '/mascots/pip-base.png'}
          alt=""
          aria-hidden="true"
          className={`h-[84px] w-[84px] object-contain drop-shadow-[0_5px_10px_rgba(18,21,28,0.10)] sm:h-[96px] sm:w-[96px] ${
            composerFocused || hovered ? 'me2-pip-float-active' : 'me2-pip-float'
          }`}
        />
      );
    }

    return (
      <div className="mb-3 rounded-2xl border border-[#E5E8EE] bg-white p-1.5 shadow-sm">
        <HelperAvatar
          helperId={targetHelperId}
          size="md"
          motion={composerFocused || hovered ? 'active' : 'static'}
        />
      </div>
    );
  };

  return (
    <div className="pointer-events-none flex items-end justify-end pr-4 sm:pr-6 -mb-3.5 relative z-20">
      <div className="pointer-events-auto flex items-center gap-2">
        {pendingApprovalCount > 0 ? (
          <button
            type="button"
            onClick={() => setActiveRoute('approvals')}
            className="mb-4 rounded-full border border-[#F0CE89] bg-[#FFFDF7] px-2.5 py-1 text-[11px] font-medium text-[#9A5D07] shadow-xs transition-colors hover:bg-[#FEF3DC] cursor-pointer"
          >
            {pendingApprovalCount} waiting for OK
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setConfigTab('avatars');
              setActiveRoute('config');
            }}
            title="Customize Me2 mascot"
            className="mb-4 hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[#E5E8EE] bg-white/95 px-2.5 py-1 text-[11px] font-medium text-[#545B68] shadow-xs transition-colors hover:border-[#CFD5E0] hover:text-[#12151C] cursor-pointer"
          >
            <HelperAvatar
              helperId={targetHelperId}
              size="xs"
              motion={composerFocused || hovered ? 'active' : 'static'}
            />
            <span>{customName}</span>
          </button>
        )}

        <button
          key={`${targetHelperId}-${activePack}`}
          type="button"
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onClick={() => {
            setConfigTab('avatars');
            setActiveRoute('config');
          }}
          title={`${customName} — click to customize Pip`}
          aria-label={`Customize ${customName}'s Pip mascot`}
          className="group me2-companion-settle transition-transform duration-200 hover:-translate-y-0.5 cursor-pointer"
        >
          {renderCompanionGraphic()}
        </button>
      </div>
    </div>
  );
};
