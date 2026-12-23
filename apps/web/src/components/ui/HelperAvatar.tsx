import React from 'react';
import { HELPER_MAP } from '../../data/helpers';
import { MASCOT_COLORS, MASCOT_VARIANTS, MascotCharacter } from '../mascot/MascotCharacter';
import { useWorkspace } from '../../state/WorkspaceContext';
import type {
  AvatarFrameShape,
  AvatarMotionState,
  AvatarTintId,
  HelperId,
} from '../../types/agent';

interface HelperAvatarProps {
  helperId: HelperId;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showLabel?: boolean;
  /** Play animated WebP expression when Spirit Totems or Chibi Doodles is active */
  animated?: boolean;
  /** Explicit expression state ('static' | 'idle' | 'active' | 'alert') */
  motion?: AvatarMotionState;
  /** Render only the transparent character art, without a framed tile. */
  bare?: boolean;
}

const PIP_SRC: Record<HelperId, string> = {
  auto: '/mascots/pip-planner.png',
  productivity: '/mascots/pip-productivity.png',
  research: '/mascots/pip-research.png',
  browser: '/mascots/pip-browser.png',
  system: '/mascots/pip-system.png',
  memory: '/mascots/pip-memory.png',
  curiosity: '/mascots/pip-base.png',
  github: '/mascots/pip-system.png',
  config: '/mascots/pip-safety.svg',
  summarizer: '/mascots/pip-research.png',
};

const TINT_STYLES: Record<
  Exclude<AvatarTintId, 'default'>,
 { bg: string; text: string; ring: string }
> = {
  iris: { bg: 'bg-[var(--route-accent-soft)]', text: 'text-[var(--route-accent-ink)]', ring: 'ring-[var(--route-accent-border)]' },
  sky: { bg: 'bg-[#122234]', text: 'text-[#7DB8F0]', ring: 'ring-[#3C3C3C]' },
  mint: { bg: 'bg-[#10231C]', text: 'text-[#5FD3A4]', ring: 'ring-[#24503C]' },
  amber: { bg: 'bg-[#2A2011]', text: 'text-[#F0B860]', ring: 'ring-[#5C4C2C]' },
  violet: { bg: 'bg-[#1A1730]', text: 'text-[#B9A8FF]', ring: 'ring-[#372B59]' },
  rose: { bg: 'bg-[#2A1520]', text: 'text-[#F48FB9]', ring: 'ring-[#582D3E]' },
  obsidian: {
    bg: 'bg-[var(--route-accent)]',
    text: 'text-white',
    ring: 'ring-[#666666]',
  },
};

const SHAPE_CLASSES: Record<AvatarFrameShape, string> = {
  circle: 'rounded-full border border-[#383838] shadow-[0_1px_2px_rgba(18,21,28,0.08)]',
  squircle:
 'rounded-xl border border-[#383838] shadow-[0_1px_2px_rgba(18,21,28,0.08)]',
  cutout: 'rounded-none border-0 bg-transparent shadow-none',
};

const SIZE_MAP = {
  xs: { box: 'h-5 w-5', img: 'h-4 w-4' },
  sm: { box: 'h-6 w-6', img: 'h-5 w-5' },
  md: { box: 'h-10 w-10', img: 'h-8 w-8' },
  lg: { box: 'h-14 w-14', img: 'h-12 w-12' },
  xl: { box: 'h-20 w-20', img: 'h-[72px] w-[72px]' },
};

export const HelperAvatar: React.FC<HelperAvatarProps> = ({
  helperId,
  size = 'sm',
  showLabel = false,
  animated = false,
  motion,
  bare = false,
}) => {
  const { config } = useWorkspace();
  const helper = HELPER_MAP[helperId] ?? HELPER_MAP.auto;
  const appearance = config.agentAppearance;
  const override = appearance.perHelper[helperId];

  const pack = override?.pack ?? appearance.globalPack;
  const shape = override?.shape ?? appearance.globalShape;
  const tint = override?.tint ?? 'default';
  const displayName = override?.customName?.trim() || helper.name;

  const effectiveMotion: AvatarMotionState =
    motion ?? (animated ? 'active' : 'static');

  const iconSrc = override?.customImageUrl || PIP_SRC[helperId] || PIP_SRC.auto;
  const usesNewMascot = !override?.customImageUrl;
  const mascotVariant = MASCOT_VARIANTS[helperId];

  const tintClasses =
    tint === 'default'
      ? {
          bg:
            pack === 'me2_mascots' || pack === 'chibi_doodles' || pack === 'spirit_totems'
              ? 'bg-white'
              : helper.accentBg,
          text: helper.accentText,
          ring: '',
        }
      : TINT_STYLES[tint];

  const dims = SIZE_MAP[size];

  const renderGraphic = (imgClass: string) => {
    const graphicClass = `${imgClass}${
      pack === 'me2_mascots' && effectiveMotion !== 'static'
        ? ` me2-pip-motion-${effectiveMotion}`
        : ''
    }`;

    return usesNewMascot ? (
      <MascotCharacter
        variant={mascotVariant}
        color={tint === 'default' ? MASCOT_COLORS[mascotVariant] : undefined}
        className={`${imgClass} shrink-0`}
        motionEnabled={effectiveMotion !== 'static'}
        isActive={effectiveMotion === 'active'}
      />
    ) : (
      <img src={iconSrc} alt="" aria-hidden="true" className={graphicClass} />
    );
  };

  if (showLabel) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${tintClasses.bg} ${tintClasses.text}`}
      >
 {renderGraphic('me2-avatar-hover h-4 w-4 shrink-0 rounded-full object-contain')}
 {displayName}
      </span>
    );
  }

  return (
    <span
      title={`${displayName} (${helper.handle})`}
      className={`me2-avatar-hover inline-flex shrink-0 items-center justify-center ${
        bare ? 'overflow-visible' : 'overflow-hidden'
      } ${dims.box} ${
        bare
          ? 'border-0 bg-transparent shadow-none'
          : `${SHAPE_CLASSES[shape]} ${
              shape === 'cutout' ? '' : tintClasses.bg
            }`
      }`}
    >
 {renderGraphic(
        override?.customImageUrl
          ? 'h-full w-full object-cover'
          : `${dims.img} object-contain`,
      )}
    </span>
  );
};
