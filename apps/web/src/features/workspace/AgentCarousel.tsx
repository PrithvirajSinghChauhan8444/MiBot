import React, { useEffect, useMemo, useRef, useState } from 'react';
import { HELPER_MAP } from '../../data/helpers';
import type { HelperId } from '../../types/agent';
import {
  MASCOT_VARIANTS,
  MascotCharacter,
} from '../../components/mascot/MascotCharacter';
import { AGENT_CARDS } from './agentCards';
import { getBotAccent } from './composerBots';

interface AgentCarouselProps {
  helperIds: HelperId[];
  selectedHelper: HelperId;
  onSelect: (id: HelperId) => void;
}

const SEARCH_RESET_MS = 1100;
const SECTOR_COUNT = 6;
const SECTOR_DEG = 360 / SECTOR_COUNT;
/** Sector centers: one sector is hidden under the input box, the rest are visible. */
const FIRST_SECTOR_CENTER = 225;
const FOCUS_SLOT = Math.floor(SECTOR_COUNT / 2);

const mod = (value: number, size: number) => ((value % size) + size) % size;

export const AgentCarousel: React.FC<AgentCarouselProps> = ({
  helperIds,
  selectedHelper,
  onSelect,
}) => {
  const items = useMemo<HelperId[]>(
    () => (helperIds.includes(selectedHelper) ? helperIds : [...helperIds, selectedHelper]),
    [helperIds, selectedHelper]
  );

  const [rotation, setRotation] = useState(() => {
    const index = Math.max(0, items.indexOf(selectedHelper));
    return (index - FOCUS_SLOT) * SECTOR_DEG;
  });
  const [query, setQuery] = useState('');
  const [hovered, setHovered] = useState(false);

  const wheelRef = useRef<HTMLDivElement | null>(null);
  const searchBufferRef = useRef('');
  const searchResetRef = useRef<number | null>(null);
  const searchModeRef = useRef(false);
  const hoveredRef = useRef(false);
  const snapTimerRef = useRef<number | null>(null);
  const rotationRef = useRef(rotation);
  const itemsRef = useRef(items);
  const onSelectRef = useRef(onSelect);
  rotationRef.current = rotation;
  itemsRef.current = items;
  onSelectRef.current = onSelect;
  hoveredRef.current = hovered;

  const slot = rotation / SECTOR_DEG;
  const base = Math.round(slot);
  const fraction = slot - base;
  const rendered = Array.from({ length: SECTOR_COUNT }, (_, offset) => {
    const id = items[mod(base + offset, items.length)];
    return {
      id,
      offset,
      angle: FIRST_SECTOR_CENTER + (offset - fraction) * SECTOR_DEG,
    };
  });

  const selectedIndex = Math.max(0, items.indexOf(selectedHelper));
  const selectedEntry = rendered.find((entry) => entry.id === selectedHelper);
  const selectedAngle = selectedEntry
    ? FIRST_SECTOR_CENTER + (selectedEntry.offset - fraction) * SECTOR_DEG
    : FIRST_SECTOR_CENTER + mod(selectedIndex - slot, SECTOR_COUNT) * SECTOR_DEG;
  const activeHelper = HELPER_MAP[selectedHelper] ?? HELPER_MAP.auto;
  const activeCard = AGENT_CARDS[selectedHelper] ?? AGENT_CARDS.auto;
  const activeAccent = getBotAccent(selectedHelper);

  const animateTo = (next: number) => {
    rotationRef.current = next;
    setRotation(next);
  };

  const scheduleSnap = () => {
    if (snapTimerRef.current) window.clearTimeout(snapTimerRef.current);
    snapTimerRef.current = window.setTimeout(() => {
      animateTo(Math.round(rotationRef.current / SECTOR_DEG) * SECTOR_DEG);
    }, 150);
  };

  const focusAgent = (id: HelperId) => {
    const index = itemsRef.current.indexOf(id);
    if (index < 0) return;
    const target = (index - FOCUS_SLOT) * SECTOR_DEG;
    const turns = Math.round((rotationRef.current - target) / 360);
    if (snapTimerRef.current) window.clearTimeout(snapTimerRef.current);
    animateTo(target + turns * 360);
  };

  const runSearch = (nextBuffer: string) => {
    searchBufferRef.current = nextBuffer;
    setQuery(nextBuffer);
    if (searchResetRef.current) window.clearTimeout(searchResetRef.current);
    searchResetRef.current = window.setTimeout(() => {
      searchBufferRef.current = '';
      searchModeRef.current = false;
      setQuery('');
    }, SEARCH_RESET_MS);

    if (!nextBuffer) return;
    const needle = nextBuffer.toLowerCase();
    const match = items.find((id) => {
      const helper = HELPER_MAP[id];
      const card = AGENT_CARDS[id];
      return (
        helper.name.toLowerCase().startsWith(needle) ||
        helper.shortLabel.toLowerCase().startsWith(needle) ||
        card.type.toLowerCase().startsWith(needle)
      );
    });
    if (match) {
      focusAgent(match);
      onSelectRef.current(match);
    }
  };

  const runSearchRef = useRef(runSearch);
  runSearchRef.current = runSearch;

  useEffect(() => {
    const node = wheelRef.current;
    if (!node) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const delta =
        Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
      animateTo(rotationRef.current - delta * 0.28);
      scheduleSnap();
    };
    node.addEventListener('wheel', handleWheel, { passive: false });
    return () => node.removeEventListener('wheel', handleWheel);
  }, []);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const isSearchChord = event.ctrlKey && event.shiftKey;
      if (isSearchChord) searchModeRef.current = true;
      const target = event.target as HTMLElement | null;
      if (
        !isSearchChord &&
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === 'Escape') {
        searchModeRef.current = false;
        searchBufferRef.current = '';
        setQuery('');
        return;
      }
      if (
        !hoveredRef.current &&
        !searchModeRef.current &&
        document.activeElement !== wheelRef.current
      ) {
        return;
      }
      if (event.key === 'Backspace') {
        runSearchRef.current(searchBufferRef.current.slice(0, -1));
        return;
      }
      if (event.key.length === 1 && /[a-z0-9 ]/i.test(event.key)) {
        if (isSearchChord) event.preventDefault();
        runSearchRef.current((searchBufferRef.current + event.key).trimStart());
      }
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (
        (event.key === 'Control' || event.key === 'Shift') &&
        !(event.ctrlKey && event.shiftKey)
      ) {
        searchModeRef.current = false;
      }
    };
    window.addEventListener('keydown', handleKey);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  useEffect(
    () => () => {
      if (searchResetRef.current) window.clearTimeout(searchResetRef.current);
      if (snapTimerRef.current) window.clearTimeout(snapTimerRef.current);
    },
    []
  );

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      if (snapTimerRef.current) window.clearTimeout(snapTimerRef.current);
      animateTo(
        (Math.round(rotationRef.current / SECTOR_DEG) + 1) * SECTOR_DEG
      );
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (snapTimerRef.current) window.clearTimeout(snapTimerRef.current);
      animateTo(
        (Math.round(rotationRef.current / SECTOR_DEG) - 1) * SECTOR_DEG
      );
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      onSelect(selectedHelper);
      return;
    }
    if (event.key === 'Escape') {
      searchModeRef.current = false;
      searchBufferRef.current = '';
      setQuery('');
    }
  };

  const handleHover = (id: HelperId) => {
    if (snapTimerRef.current) window.clearTimeout(snapTimerRef.current);
    onSelect(id);
  };

  return (
    <div className="me2-carousel-wrap relative flex items-center justify-end gap-2">
      <div className="flex min-w-0 max-w-[168px] items-center gap-1 text-[11px] leading-tight">
        <span className="truncate font-semibold text-[#F5F5F5]">{activeHelper.name}</span>
        <span className="shrink-0 text-[#6E6E6E]">·</span>
        <span className="shrink-0" style={{ color: activeAccent }}>
          {activeCard.type}
        </span>
      </div>

      <div
        ref={wheelRef}
        role="group"
        aria-label="Agent disk. Scroll or use arrow keys to rotate, hover and type (or Ctrl+Shift) to search."
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onPointerDown={(event) => event.currentTarget.focus()}
        className="me2-carousel relative h-[148px] w-[148px] rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[var(--bot-accent,#f0a23c)] sm:h-[200px] sm:w-[200px]"
        style={
          {
            '--bot-accent': activeAccent,
            background: `repeating-conic-gradient(from 15deg, #090909 0deg 1.1deg, #151515 1.1deg ${SECTOR_DEG}deg)`,
          } as React.CSSProperties
        }
      >
        <span
          aria-hidden="true"
          className="me2-carousel__sector"
          style={
            {
              '--sector': `${SECTOR_DEG}deg`,
              transform: `rotate(${selectedAngle}deg)`,
            } as React.CSSProperties
          }
        />
        <span
          aria-hidden="true"
          className="me2-carousel__arc"
          style={{ transform: `rotate(${selectedAngle}deg)` }}
        />
        <span aria-hidden="true" className="me2-carousel__hub">
          <span className="me2-carousel__hub-type">{activeCard.type}</span>
        </span>

        {rendered.map(({ id, offset, angle }) => {
          const rad = (angle * Math.PI) / 180;
          const depth = Math.cos(rad);
          const x = Math.sin(rad);
          const y = -depth;
          const scale = 0.9 + ((depth + 1) / 2) * 0.15;
          const helper = HELPER_MAP[id] ?? HELPER_MAP.auto;
          const accent = getBotAccent(id);
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              onMouseEnter={() => handleHover(id)}
              aria-label={`${helper.name} agent`}
              aria-pressed={id === selectedHelper}
              tabIndex={-1}
              className="me2-carousel__item absolute left-1/2 top-1/2 flex h-10 w-10 items-center justify-center rounded-full border outline-none sm:h-12 sm:w-12"
              style={
                {
                  '--item-accent': accent,
                  '--enter-delay': `${offset * 20}ms`,
                  transform: `translate(-50%, -50%) translate(calc(var(--orbit, 54px) * ${x.toFixed(
                    3
                  )}), calc(var(--orbit, 54px) * ${y.toFixed(3)})) scale(${scale.toFixed(3)})`,
                  zIndex: Math.round(100 + depth * 100),
                } as React.CSSProperties
              }
            >
              <MascotCharacter
                variant={MASCOT_VARIANTS[id]}
                color={accent}
                isActive={id === selectedHelper}
                className="h-6 w-6 sm:h-7 sm:w-7"
              />
            </button>
          );
        })}

        {query && (
          <span className="me2-carousel__query" aria-live="polite">
            {query}
          </span>
        )}
      </div>
    </div>
  );
};
