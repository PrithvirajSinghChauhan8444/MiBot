import React from 'react';
import { MascotCharacter } from '../../components/mascot/MascotCharacter';
import { resolveAgentMascotDesign } from '../../components/mascot/mascotPresets';
import type {
  AgentAppearanceSettings,
  HelperId,
  SpecialistHelper,
} from '../../types/agent';

export interface PerimeterSlotSpec {
  zone: 'top' | 'left' | 'right' | 'bottom';
  /** CSS Grid / Flexbox alignment classes to scatter each mascot asymmetrically inside its track. */
  placementClass: string;
  size: string;
  rotateDeg: number;
  durationSec: number;
  delaySec: number;
}

/**
 * Asymmetric perimeter slots spanning all four edges of the page using native CSS Grid/Flex
 * alignment (no fixed pixel coordinates), keeping every specialist separated from neighbors
 * and from the centered hero column.
 */
const PERIMETER_SLOTS: readonly PerimeterSlotSpec[] = [
  // Top edge (3 specialists across an asymmetric 4-column grid, leaving col 3 open)
  {
    zone: 'top',
    placementClass: 'col-start-1 self-end justify-self-start sm:justify-self-center',
    size: 'clamp(4.25rem, 6.2vw, 5.75rem)',
    rotateDeg: -7,
    durationSec: 6.1,
    delaySec: -1.2,
  },
  {
    zone: 'top',
    placementClass: 'col-start-2 self-start justify-self-end',
    size: 'clamp(4.75rem, 6.8vw, 6.25rem)',
    rotateDeg: 5,
    durationSec: 6.8,
    delaySec: -3.5,
  },
  {
    zone: 'top',
    placementClass: 'col-start-3 sm:col-start-4 self-center justify-self-end sm:justify-self-center',
    size: 'clamp(4rem, 5.8vw, 5.4rem)',
    rotateDeg: 8,
    durationSec: 5.9,
    delaySec: -2.1,
  },

  // Left wing (2 specialists staggered toward outer and inner edges)
  {
    zone: 'left',
    placementClass: 'md:self-start',
    size: 'clamp(4.5rem, 6.8vw, 6.5rem)',
    rotateDeg: -6,
    durationSec: 6.6,
    delaySec: -4.2,
  },
  {
    zone: 'left',
    placementClass: 'md:self-end',
    size: 'clamp(4.85rem, 7.2vw, 6.85rem)',
    rotateDeg: 4,
    durationSec: 7.2,
    delaySec: -1.6,
  },

  // Right wing (3 specialists — intentionally asymmetric vs left wing's 2)
  {
    zone: 'right',
    placementClass: 'md:self-center',
    size: 'clamp(4.6rem, 6.9vw, 6.6rem)',
    rotateDeg: 7,
    durationSec: 6.4,
    delaySec: -0.9,
  },
  {
    zone: 'right',
    placementClass: 'md:self-end',
    size: 'clamp(4.2rem, 6.1vw, 5.85rem)',
    rotateDeg: -8,
    durationSec: 7.0,
    delaySec: -3.9,
  },
  {
    zone: 'right',
    placementClass: 'md:self-start',
    size: 'clamp(4.7rem, 7vw, 6.5rem)',
    rotateDeg: -4,
    durationSec: 5.7,
    delaySec: -2.6,
  },

  // Bottom edge (2 specialists offset across a 4-column grid)
  {
    zone: 'bottom',
    placementClass: 'col-start-1 sm:col-start-2 self-center justify-self-start',
    size: 'clamp(4.25rem, 6.1vw, 5.75rem)',
    rotateDeg: -5,
    durationSec: 6.5,
    delaySec: -4.8,
  },
  {
    zone: 'bottom',
    placementClass: 'col-start-2 sm:col-start-3 self-start justify-self-end',
    size: 'clamp(4.65rem, 6.6vw, 6.15rem)',
    rotateDeg: 6,
    durationSec: 6.9,
    delaySec: -1.8,
  },
];

export interface PlacedPerimeterHelper {
  helper: SpecialistHelper;
  slot: PerimeterSlotSpec;
}

export function partitionPerimeterHelpers(helpers: SpecialistHelper[]): {
  top: PlacedPerimeterHelper[];
  left: PlacedPerimeterHelper[];
  right: PlacedPerimeterHelper[];
  bottom: PlacedPerimeterHelper[];
} {
  const buckets = {
    top: [] as PlacedPerimeterHelper[],
    left: [] as PlacedPerimeterHelper[],
    right: [] as PlacedPerimeterHelper[],
    bottom: [] as PlacedPerimeterHelper[],
  };

  helpers
    .filter((helper) => helper.enabled && helper.id !== 'auto')
    .slice(0, PERIMETER_SLOTS.length)
    .forEach((helper, index) => {
      const slot = PERIMETER_SLOTS[index];
      buckets[slot.zone].push({ helper, slot });
    });

  return buckets;
}

interface PerimeterMascotNodeProps {
  placed: PlacedPerimeterHelper;
  agentAppearance: AgentAppearanceSettings;
  isSelected: boolean;
  onSelectHelper: (helperId: HelperId) => void;
}

export const PerimeterMascotNode: React.FC<PerimeterMascotNodeProps> = ({
  placed,
  agentAppearance,
  isSelected,
  onSelectHelper,
}) => {
  const { helper, slot } = placed;
  const design = resolveAgentMascotDesign(agentAppearance, helper.id);

  const floatStyle = {
    '--constellation-dur': `${slot.durationSec}s`,
    '--constellation-delay': `${slot.delaySec}s`,
    '--constellation-rot': `${slot.rotateDeg}deg`,
  } as React.CSSProperties;

  return (
    <div
      className={`${slot.placementClass} relative shrink-0 ${
        isSelected ? 'z-20' : 'z-10 hover:z-30 focus-within:z-30'
      }`}
    >
      <div className="me2-constellation-float p-1.5" style={floatStyle}>
        <button
          type="button"
          onClick={() => onSelectHelper(isSelected ? 'auto' : helper.id)}
          data-selected={isSelected ? 'true' : 'false'}
          aria-pressed={isSelected}
          aria-label={`${isSelected ? 'Deselect' : 'Select'} ${helper.name} (${helper.handle})`}
          title={`${helper.name} · ${helper.tagline}`}
          style={{ '--node-glow': design.color } as React.CSSProperties}
          className="me2-constellation-node group relative flex flex-col items-center rounded-2xl p-0.5 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)]"
        >
          <div style={{ width: slot.size, height: slot.size }}>
            <MascotCharacter
              variant={design.shape}
              color={design.color}
              eyes={design.eyes}
              motionEnabled
              isActive={isSelected}
              className="h-full w-full"
            />
          </div>
          <span
            className={`pointer-events-none absolute -bottom-1.5 whitespace-nowrap rounded-full border border-line bg-surface-elevated/95 px-2 py-0.5 text-[10px] font-medium text-ink shadow-xs transition-opacity duration-200 ${
              isSelected
                ? 'opacity-95'
                : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'
            }`}
          >
            {helper.name}
          </span>
        </button>
      </div>
    </div>
  );
};
