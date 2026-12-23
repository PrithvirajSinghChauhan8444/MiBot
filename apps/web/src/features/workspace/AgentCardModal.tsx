import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Heart, X } from 'lucide-react';
import {
  MASCOT_VARIANTS,
  MascotCharacter,
} from '../../components/mascot/MascotCharacter';
import { HELPER_MAP } from '../../data/helpers';
import type { HelperId } from '../../types/agent';
import { AGENT_CARDS } from './agentCards';
import { COMPOSER_BOT_IDS, getBotAccent } from './composerBots';

interface AgentCardModalProps {
  helperId: HelperId | null;
  onClose: () => void;
  onSelect: (id: HelperId) => void;
}

const ENERGY_PIPS = [1, 2, 3];

export const AgentCardModal: React.FC<AgentCardModalProps> = ({
  helperId,
  onClose,
  onSelect,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [previewId, setPreviewId] = useState<HelperId | null>(helperId);

  useEffect(() => {
    setPreviewId(helperId);
  }, [helperId]);

  const deck = useMemo<HelperId[]>(
    () =>
      helperId && !COMPOSER_BOT_IDS.includes(helperId)
        ? [helperId, ...COMPOSER_BOT_IDS]
        : COMPOSER_BOT_IDS,
    [helperId]
  );

  const shownId = (previewId ?? helperId) as HelperId;
  const currentIndex = shownId ? deck.indexOf(shownId) : -1;
  const stepCard = (direction: -1 | 1) => {
    if (currentIndex < 0) return;
    const next = deck[(currentIndex + direction + deck.length) % deck.length];
    setPreviewId(next);
  };

  useEffect(() => {
    if (!helperId) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowLeft') {
        setPreviewId(deck[(currentIndex - 1 + deck.length) % deck.length]);
      }
      if (event.key === 'ArrowRight') {
        setPreviewId(deck[(currentIndex + 1) % deck.length]);
      }
      if (event.key === 'Enter' && previewId && previewId !== helperId) {
        onSelect(previewId);
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [helperId, currentIndex, deck, onClose, onSelect, previewId]);

  if (!helperId) return null;

  const helper = HELPER_MAP[shownId] ?? HELPER_MAP.auto;
  const card = AGENT_CARDS[shownId] ?? AGENT_CARDS.auto;
  const accent = getBotAccent(shownId);
  const variant = MASCOT_VARIANTS[shownId] ?? MASCOT_VARIANTS.auto;
  const isActive = shownId === helperId;

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const node = cardRef.current;
    if (!node) return;
    const bounds = node.getBoundingClientRect();
    const px = (event.clientX - bounds.left) / bounds.width - 0.5;
    const py = (event.clientY - bounds.top) / bounds.height - 0.5;
    node.style.setProperty('--tilt-y', `${(px * 14).toFixed(2)}deg`);
    node.style.setProperty('--tilt-x', `${(-py * 12).toFixed(2)}deg`);
    node.style.setProperty('--glare-x', `${((px + 0.5) * 100).toFixed(1)}%`);
    node.style.setProperty('--glare-y', `${((py + 0.5) * 100).toFixed(1)}%`);
  };

  const handlePointerLeave = () => {
    const node = cardRef.current;
    if (!node) return;
    node.style.setProperty('--tilt-y', '0deg');
    node.style.setProperty('--tilt-x', '0deg');
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center px-4 py-14 sm:py-12"
      role="dialog"
      aria-modal="true"
      aria-label={`${helper.name} agent card`}
    >
      <button
        type="button"
        aria-label="Close agent card"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-black/85"
      />

      <div className="relative flex w-full max-w-[430px] flex-col items-center gap-3">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close agent card"
          className="me2-agent-card-nav absolute -top-9 right-0 z-10 sm:-right-2"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="relative flex w-full items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => stepCard(-1)}
            aria-label="Previous agent card"
            className="me2-agent-card-nav me2-agent-card-nav--side absolute left-1 z-10 sm:-left-12"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div
            ref={cardRef}
            onPointerMove={handlePointerMove}
            onPointerLeave={handlePointerLeave}
            className="me2-agent-card me2-scroll relative max-h-[calc(100vh-10.5rem)] w-full max-w-[350px] overflow-y-auto rounded-[24px] border-2 p-3"
            style={
              {
                '--card-accent': accent,
              } as React.CSSProperties
            }
          >
          <div className="me2-agent-card__holo" aria-hidden="true" />
          <div className="me2-agent-card__glare" aria-hidden="true" />

          <header className="flex items-center justify-between gap-2">
            <span className="me2-agent-card__kicker">
              {card.stage} · Agent Card
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-wide text-[#F5F5F5]">
              <span className="text-[9px] font-semibold text-[#8A8A8A]">HP</span>
              {card.hp}
              <Heart
                className="h-3 w-3 fill-current"
                style={{ color: accent }}
                aria-hidden="true"
              />
            </span>
          </header>

          <div className="mt-1.5 flex items-end justify-between gap-2">
            <div className="min-w-0">
              <h2 className="truncate text-[17px] font-bold leading-tight tracking-tight text-[#F5F5F5]">
                {card.title}
              </h2>
              <p className="truncate text-[11px] font-medium text-[#9A9A9A]">
                {helper.name} · {helper.handle}
              </p>
            </div>
            <span
              className="me2-agent-card__type shrink-0"
              style={{
                color: accent,
                borderColor: `color-mix(in srgb, ${accent} 44%, #333333)`,
              }}
            >
              {card.type}
            </span>
          </div>

          <div className="me2-agent-card__art mt-2.5">
            <span className="me2-agent-card__art-glow" aria-hidden="true" />
            <span className="me2-agent-card__number">NO. {card.number}</span>
            <span className="me2-agent-card__rarity">{card.rarity}</span>
            <div className="me2-bot-float relative z-10" style={{ animationDuration: '3.2s' }}>
              <MascotCharacter
                variant={variant}
                color={accent}
                isActive
                motionEnabled
                alt={`${helper.name} mascot`}
                className="h-28 w-28 drop-shadow-[0_14px_24px_rgba(0,0,0,0.55)] sm:h-32 sm:w-32"
              />
            </div>
            <span className="me2-agent-card__model">{card.model}</span>
          </div>

          <p className="mt-2.5 text-[11px] leading-relaxed text-[#B8B8B8]">
            {card.flavor}
          </p>

          <section className="mt-2.5 space-y-1.5" aria-label="Moves">
            {card.moves.map((move) => (
              <div key={move.name} className="me2-agent-card__move">
                <div className="flex items-center gap-1.5">
                  <span className="flex items-center gap-0.5" aria-hidden="true">
                    {ENERGY_PIPS.map((pip) => (
                      <span
                        key={pip}
                        className={`me2-agent-card__pip ${
                          pip <= move.cost ? 'is-filled' : ''
                        }`}
                      />
                    ))}
                  </span>
                  <span className="text-[11px] font-bold tracking-tight text-[#F5F5F5]">
                    {move.name}
                  </span>
                  <span className="ml-auto text-[12px] font-bold tabular-nums" style={{ color: accent }}>
                    {move.power}
                  </span>
                </div>
                <p className="mt-0.5 pl-[26px] text-[10px] leading-snug text-[#9A9A9A]">
                  {move.description}
                </p>
              </div>
            ))}
          </section>

          <section className="mt-2.5" aria-label="Tools">
            <div className="mb-1 text-[8px] font-bold uppercase tracking-[0.14em] text-[#7E7E7E]">
              Toolkit
            </div>
            <div className="flex flex-wrap gap-1">
              {card.tools.map((tool) => (
                <code
                  key={tool}
                  className="rounded-md border border-[#2E2E2E] bg-[#151515] px-1.5 py-0.5 text-[9px] font-medium text-[#C8C8C8]"
                >
                  {tool}
                </code>
              ))}
            </div>
          </section>

          <section className="mt-2.5 grid grid-cols-3 gap-1.5" aria-label="Stats">
            {card.stats.map((stat) => (
              <div
                key={stat.label}
                className="rounded-lg border border-[#262626] bg-[#141414] px-1.5 py-1"
              >
                <div className="flex items-baseline justify-between gap-1">
                  <span className="truncate text-[8px] font-semibold uppercase tracking-wide text-[#8A8A8A]">
                    {stat.label}
                  </span>
                  <span className="text-[10px] font-bold tabular-nums text-[#F5F5F5]">
                    {stat.value}
                  </span>
                </div>
                <div className="mt-1 h-1 overflow-hidden rounded-full bg-[#262626]">
                  <span
                    className="block h-full rounded-full"
                    style={{
                      width: `${stat.value}%`,
                      backgroundColor: accent,
                    }}
                  />
                </div>
              </div>
            ))}
          </section>

          <footer className="mt-2.5 grid grid-cols-3 gap-1.5 border-t border-[#262626] pt-2 text-[9px]">
            <div>
              <div className="text-[8px] uppercase tracking-wide text-[#7E7E7E]">
                Weakness
              </div>
              <div className="truncate font-semibold text-[#D8D8D8]">{card.weakness}</div>
            </div>
            <div>
              <div className="text-[8px] uppercase tracking-wide text-[#7E7E7E]">
                Resistance
              </div>
              <div className="truncate font-semibold text-[#D8D8D8]">{card.resistance}</div>
            </div>
            <div className="text-right">
              <div className="text-[8px] uppercase tracking-wide text-[#7E7E7E]">
                Retreat
              </div>
              <div className="truncate font-semibold text-[#D8D8D8]">{card.retreat}</div>
            </div>
          </footer>
        </div>

          <button
            type="button"
            onClick={() => stepCard(1)}
            aria-label="Next agent card"
            className="me2-agent-card-nav me2-agent-card-nav--side absolute right-1 z-10 sm:-right-12"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Switch agent card"
          className="flex items-center justify-center gap-1.5"
        >
          {deck.map((id) => {
            const active = id === shownId;
            const thumbAccent = getBotAccent(id);
            const thumb = HELPER_MAP[id] ?? HELPER_MAP.auto;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`Show ${thumb.name} card`}
                onClick={() => setPreviewId(id)}
                className={`me2-agent-thumb flex h-9 w-9 items-center justify-center rounded-full border ${
                  active ? 'is-active' : ''
                }`}
                style={
                  {
                    '--thumb-accent': thumbAccent,
                  } as React.CSSProperties
                }
              >
                <MascotCharacter
                  variant={MASCOT_VARIANTS[id]}
                  color={thumbAccent}
                  className="h-5 w-5"
                />
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            if (isActive) return;
            onSelect(shownId);
            onClose();
          }}
          disabled={isActive}
          className="me2-agent-card-use inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[11px] font-semibold disabled:cursor-default"
          style={
            {
              '--use-accent': accent,
            } as React.CSSProperties
          }
        >
          {isActive ? 'Active agent' : `Use ${helper.shortLabel}`}
        </button>
      </div>
    </div>,
    document.body
  );
};
