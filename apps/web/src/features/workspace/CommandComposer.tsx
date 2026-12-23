import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  IdCard,
  Mic,
  Paperclip,
  Sparkles,
  X,
} from 'lucide-react';
import { USE_MOCKS } from '../../api/client';
import { HelperAvatar } from '../../components/ui/HelperAvatar';
import {
  MASCOT_VARIANTS,
  MascotCharacter,
} from '../../components/mascot/MascotCharacter';
import { HELPER_MAP } from '../../data/helpers';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { HelperId } from '../../types/agent';
import type { ComposerAttachment } from '../../types/chat';
import type { SafetyMode } from '../../types/config';
import { AgentCardModal } from './AgentCardModal';
import { AGENT_CARDS } from './agentCards';
import {
  COMPOSER_BOT_IDS,
  getBotAccent,
  getBotPlaceholder,
} from './composerBots';

const SAMPLE_ATTACHMENTS = [
 'Electric_Bill_Nov.pdf',
 'Syllabus_Deadlines.docx',
 'Downloads_Screenshot.png',
];

const SAFETY_LABELS: Record<SafetyMode, string> = {
  supervised: 'Supervised',
  read_only: 'Read-Only',
  trusted: 'Auto-Safe',
};

interface CommandComposerProps {
  compact?: boolean;
}

export const CommandComposer: React.FC<CommandComposerProps> = ({
  compact = false,
}) => {
  const {
    submitPrompt,
    helpers,
    selectedHelper,
    setSelectedHelper,
    config,
    setSafetyMode,
    setActiveRoute,
    setConfigTab,
  } = useWorkspace();

  const [value, setValue] = useState('');
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const [composerFocused, setComposerFocused] = useState(false);
  const [openMenu, setOpenMenu] = useState<'attach' | 'helpers' | 'options' | null>(null);
  const [cardOpen, setCardOpen] = useState(false);
  const [previewHelper, setPreviewHelper] = useState<HelperId | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const peekTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const cardRefs = useRef<Partial<Record<HelperId, HTMLButtonElement | null>>>({});

  useEffect(
    () => () => {
      if (peekTimerRef.current) window.clearTimeout(peekTimerRef.current);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    },
    []
  );

  const enabledHelpers = helpers.filter((h) => h.enabled);
  const activeHelper =
    helpers.find((h) => h.id === selectedHelper) ??
    HELPER_MAP[selectedHelper] ??
    HELPER_MAP.auto;
  const activeAccent = getBotAccent(selectedHelper);

  const handleSend = () => {
    if (!value.trim() && attachments.length === 0) return;
    submitPrompt(value, selectedHelper, attachments);
    setValue('');
    setAttachments([]);
    setOpenMenu(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handlePickFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const picked: ComposerAttachment[] = Array.from(files).map((file) => ({
      id: `file-${file.name}-${file.size}-${file.lastModified}`,
      filename: file.name,
      file,
    }));
    setAttachments((prev) => {
      const seen = new Set(prev.map((item) => item.id));
      const next = [...prev];
      for (const item of picked) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          next.push(item);
        }
      }
      return next;
    });
    e.target.value = '';
    setOpenMenu(null);
  };

  const toggleSampleAttachment = (name: string) => {
    const sampleId = `sample-${name}`;
    setAttachments((prev) =>
      prev.some((item) => item.id === sampleId)
        ? prev.filter((item) => item.id !== sampleId)
        : [...prev, { id: sampleId, filename: name }]
    );
  };

  const selectedBot = HELPER_MAP[selectedHelper] ?? HELPER_MAP.auto;
  const previewHelperData = previewHelper ? HELPER_MAP[previewHelper] : null;
  const previewCardData = previewHelper ? AGENT_CARDS[previewHelper] : null;
  const previewAccent = previewHelper ? getBotAccent(previewHelper) : activeAccent;
  const dockBotIds = COMPOSER_BOT_IDS.includes(selectedHelper)
    ? COMPOSER_BOT_IDS
    : [...COMPOSER_BOT_IDS, selectedHelper];

  const selectBot = (botId: HelperId) => {
    setSelectedHelper(botId);
    setPreviewHelper(botId);
  };

  const clearPeekTimers = () => {
    if (peekTimerRef.current) window.clearTimeout(peekTimerRef.current);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    peekTimerRef.current = null;
    hideTimerRef.current = null;
  };

  const showPeekNow = (botId: HelperId) => {
    clearPeekTimers();
    setPreviewHelper(botId);
  };

  const schedulePeek = (botId: HelperId) => {
    clearPeekTimers();
    peekTimerRef.current = window.setTimeout(() => setPreviewHelper(botId), 160);
  };

  const cancelHidePeek = () => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = null;
  };

  const scheduleHidePeek = () => {
    if (peekTimerRef.current) window.clearTimeout(peekTimerRef.current);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => setPreviewHelper(null), 110);
  };

  const openFullCard = (botId: HelperId = selectedHelper) => {
    clearPeekTimers();
    setSelectedHelper(botId);
    setPreviewHelper(null);
    setCardOpen(true);
  };

  const handleComposerShortcut = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!event.altKey || !/^[1-5]$/.test(event.key)) return;
    const target = COMPOSER_BOT_IDS[Number(event.key) - 1];
    if (!target) return;
    event.preventDefault();
    selectBot(target);
    cardRefs.current[target]?.focus();
  };

  const handleDockKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const step = event.key === 'ArrowRight' ? 1 : -1;
      const nextIndex = (index + step + dockBotIds.length) % dockBotIds.length;
      const nextId = dockBotIds[nextIndex];
      cardRefs.current[nextId]?.focus();
      showPeekNow(nextId);
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (/^[1-5]$/.test(event.key)) {
      const target = dockBotIds[Number(event.key) - 1] ?? COMPOSER_BOT_IDS[Number(event.key) - 1];
      if (target) {
        event.preventDefault();
        selectBot(target);
        cardRefs.current[target]?.focus();
      }
      return;
    }
    if (event.key.toLowerCase() === 'i') {
      event.preventDefault();
      openFullCard(previewHelper ?? selectedHelper);
      return;
    }
    if (event.key === 'Escape') {
      setPreviewHelper(null);
    }
  };

  return (
    <div
      onKeyDown={handleComposerShortcut}
      className={
        compact
          ? 'px-3 pb-3 pt-1.5'
          : 'px-4 pb-4 pt-[96px] sm:px-8 sm:pb-6 sm:pt-16'
      }
    >
      <div
        className={`me2-bot-arena relative mx-auto ${compact ? 'w-full' : 'max-w-[780px]'}`}
        style={{ '--bot-accent': activeAccent } as React.CSSProperties}
      >
        {!compact && (
          <div className="me2-bot-dockwrap pointer-events-none absolute inset-x-0 bottom-full z-10 flex flex-col items-center">
            {/* Free hover/keyboard preview: never changes selection on its own */}
            {previewHelperData && previewCardData && (
              <div
                className="me2-bot-peek pointer-events-auto mb-2 hidden w-full max-w-[500px] items-center gap-2.5 rounded-xl border px-3 py-1.5 sm:flex"
                onMouseEnter={cancelHidePeek}
                onMouseLeave={scheduleHidePeek}
                style={
                  {
                    '--peek-accent': previewAccent,
                  } as React.CSSProperties
                }
                aria-live="polite"
              >
                <span className="me2-bot-peek__avatar relative flex h-9 w-9 shrink-0 items-center justify-center">
                  <MascotCharacter
                    variant={MASCOT_VARIANTS[previewHelper as HelperId]}
                    color={previewAccent}
                    className="h-7 w-7"
                  />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[11px] font-bold text-[#F5F5F5]">
                      {previewHelperData.name}
                    </span>
                    <span className="me2-bot-peek__tag">{previewCardData.type}</span>
                    <span className="truncate text-[10px] text-[#8A8A8A]">
                      · {previewHelperData.tagline}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-1 overflow-hidden">
                    {previewCardData.tools.slice(0, 4).map((tool) => (
                      <code key={tool} className="me2-bot-peek__tool">
                        {tool}
                      </code>
                    ))}
                  </div>
                </div>
                <div className="hidden shrink-0 flex-col items-end gap-1 text-[9px] text-[#8A8A8A] md:flex">
                  <span className="text-[#C8C8C8]">
                    {previewHelper === selectedHelper ? 'Selected' : 'Click to select'}
                  </span>
                  <button
                    type="button"
                    onClick={() => openFullCard(previewHelper as HelperId)}
                    className="me2-bot-peek__more inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 font-semibold transition-colors"
                  >
                    <IdCard className="h-2.5 w-2.5" aria-hidden="true" />
                    Card · i
                  </button>
                </div>
              </div>
            )}

            {/* Stable deck: one click selects, nothing moves or disappears */}
            <div
              role="group"
              aria-label="Choose an agent for this message"
              className="me2-bot-deck pointer-events-auto flex translate-y-[16px] items-end justify-center"
              onMouseLeave={scheduleHidePeek}
            >
              {dockBotIds.map((botId, index) => {
                const bot = HELPER_MAP[botId];
                const accent = getBotAccent(botId);
                const variant = MASCOT_VARIANTS[botId];
                const active = selectedHelper === botId;
                const previewed = previewHelper === botId;
                return (
                  <button
                    key={botId}
                    ref={(node) => {
                      cardRefs.current[botId] = node;
                    }}
                    type="button"
                    onClick={() => selectBot(botId)}
                    onDoubleClick={() => openFullCard(botId)}
                    onMouseEnter={() => schedulePeek(botId)}
                    onFocus={() => showPeekNow(botId)}
                    onBlur={scheduleHidePeek}
                    onKeyDown={(event) => handleDockKeyDown(event, index)}
                    aria-label={`Select ${bot.name} agent`}
                    aria-pressed={active}
                    className={`me2-bot-card group relative flex h-[70px] w-11 shrink-0 flex-col items-center justify-end rounded-t-[16px] pb-1.5 outline-none focus-visible:ring-2 focus-visible:ring-[var(--bot-card-accent)] cursor-pointer sm:h-[78px] sm:w-[52px] ${
                      active ? 'is-active' : ''
                    } ${previewed ? 'is-previewed' : ''}`}
                    style={
                      {
                        '--bot-card-accent': accent,
                      } as React.CSSProperties
                    }
                  >
                    <span aria-hidden="true" className="me2-bot-card__sheen" />
                    <span aria-hidden="true" className="me2-bot-card__rim" />
                    <span aria-hidden="true" className="me2-bot-card__glow" />
                    <span aria-hidden="true" className="me2-bot-card__key">
                      {index + 1}
                    </span>
                    {active && (
                      <span aria-hidden="true" className="me2-bot-card__active">
                        <Check className="h-2 w-2" strokeWidth={3.5} />
                      </span>
                    )}
                    <span
                      className="me2-bot-float relative z-10 block"
                      style={{
                        animationDelay: `${index * 380}ms`,
                        animationDuration: `${3.2 + (index % 3) * 0.45}s`,
                      }}
                    >
                      <MascotCharacter
                        variant={variant}
                        color={accent}
                        motionEnabled
                        isActive={active}
                        className="h-10 w-10 brightness-95 drop-shadow-[0_4px_8px_rgba(0,0,0,0.45)] transition-[filter,transform] duration-300 group-hover:scale-105 group-hover:brightness-110 sm:h-11 sm:w-11"
                      />
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Compact mobile strip for the selected agent */}
            <div
              className="me2-bot-mobilebar pointer-events-auto mt-5 flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] sm:hidden"
              style={
                {
                  '--peek-accent': activeAccent,
                } as React.CSSProperties
              }
            >
              <span className="font-semibold text-[#F5F5F5]">{selectedBot.shortLabel}</span>
              <span className="text-[#8A8A8A]">selected</span>
              <button
                type="button"
                onClick={() => openFullCard(selectedHelper)}
                aria-label={`Open ${selectedBot.name} card`}
                className="me2-bot-peek__more inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 font-semibold"
              >
                <IdCard className="h-2.5 w-2.5" aria-hidden="true" />
                Card
              </button>
            </div>
          </div>
        )}

 {/* Popover Menus (anchored above composer so never clipped) */}
 {openMenu === 'attach' && (
          <div className="me2-surface-popover me2-animate-popover absolute bottom-full left-0 z-30 mb-2 w-72 rounded-2xl border p-3">
            <div className="flex items-center justify-between pb-2 text-xs font-semibold text-[#F5F5F5]">
              <span>Attach files for Me2</span>
              <button
                type="button"
                onClick={() => setOpenMenu(null)}
                aria-label="Close attach menu"
                className="rounded-md p-0.5 text-[#A2A2A2] hover:bg-[#222222] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#414141] bg-[#161616] px-3 py-2 text-xs font-medium text-[#F5F5F5] hover:bg-[#222222] cursor-pointer"
            >
              <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
              Choose from computer
            </button>
 {USE_MOCKS && (
              <>
                <div className="mt-2 mb-1.5 text-[11px] font-medium text-[#A2A2A2]">
                  Or try a sample file
                </div>
                <div className="space-y-1">
 {SAMPLE_ATTACHMENTS.map((file) => {
                    const sampleId = `sample-${file}`;
                    const picked = attachments.some((item) => item.id === sampleId);
                    return (
                      <button
                        key={file}
                        type="button"
                        onClick={() => toggleSampleAttachment(file)}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-[#F5F5F5] hover:bg-[#161616] cursor-pointer"
                      >
                        <span className="truncate">{file}</span>
 {picked && <Check className="h-3.5 w-3.5 text-[#5FD3A4]" />}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

 {openMenu === 'helpers' && (
          <div className="me2-surface-popover me2-animate-popover absolute bottom-full left-12 z-30 mb-2 w-80 rounded-2xl border p-2.5">
            <div className="flex items-center justify-between px-2 pb-2 text-xs font-semibold text-[#F5F5F5]">
              <span>Choose who handles this</span>
              <button
                type="button"
                onClick={() => setOpenMenu(null)}
                aria-label="Close helper selector"
                className="rounded-md p-0.5 text-[#A2A2A2] hover:bg-[#222222] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="max-h-64 space-y-1 overflow-y-auto me2-scroll">
 {enabledHelpers.map((helper) => {
                const active = selectedHelper === helper.id;
                return (
                  <button
                    key={helper.id}
                    type="button"
                    onClick={() => {
                      setSelectedHelper(helper.id as HelperId);
                      setOpenMenu(null);
                    }}
                    className={`group flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer ${
                      active ? 'bg-[#222222]' : 'hover:bg-[#161616]'
                    }`}
                    style={
                      active
                        ? {
                            backgroundColor:
                              'color-mix(in srgb, var(--bot-accent) 14%, #171717)',
                          }
                        : undefined
                    }
                  >
                    <HelperAvatar helperId={helper.id} size="sm" animated={active} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#F5F5F5]">
 {helper.name}
                        </span>
 {active && (
                          <Check className="h-3.5 w-3.5 text-[#F5F5F5]" />
                        )}
                      </div>
                      <p className="truncate text-[11px] text-[#A2A2A2]">
 {helper.tagline}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

 {openMenu === 'options' && (
          <div className="me2-surface-popover me2-animate-popover absolute bottom-full left-28 z-30 mb-2 w-72 rounded-2xl border p-3">
            <div className="flex items-center justify-between pb-2 text-xs font-semibold text-[#F5F5F5]">
              <span>Safety & execution mode</span>
              <button
                type="button"
                onClick={() => setOpenMenu(null)}
                aria-label="Close options"
                className="rounded-md p-0.5 text-[#A2A2A2] hover:bg-[#222222] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-1.5">
 {(
                [
 {
                    id: 'supervised',
                    title: 'Supervised (Recommended)',
                    desc: 'Asks 1-click OK before sending or modifying files',
                  },
 {
                    id: 'read_only',
                    title: 'Read-Only Preview',
                    desc: 'Only looks up info; never changes files or sends',
                  },
 {
                    id: 'trusted',
                    title: 'Auto-Safe Routines',
                    desc: 'Runs low-risk steps without pausing',
                  },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => {
                    setSafetyMode(mode.id);
                    setOpenMenu(null);
                  }}
                  className={`w-full rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                    config.safetyMode === mode.id
                      ? 'border-[var(--route-accent)] bg-[#161616]'
                      : 'border-[#333333] hover:bg-[#161616]'
                  }`}
                >
                  <div className="text-xs font-semibold text-[#F5F5F5]">
 {mode.title}
                  </div>
                  <div className="text-[11px] text-[#A2A2A2]">{mode.desc}</div>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                setConfigTab('safety');
                setActiveRoute('config');
              }}
              className="mt-2.5 w-full rounded-lg py-1.5 text-center text-xs font-medium text-[var(--route-accent-ink)] hover:bg-[var(--route-accent-soft)] cursor-pointer"
            >
              Open full safety settings →
            </button>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={handlePickFiles}
        />


 {/* Floating Composer Box */}
        <div
          className={`me2-surface me2-bot-composer relative z-20 border ${
            compact ? 'rounded-2xl px-3 pb-2.5 pt-2.5' : 'rounded-[20px] px-4 pb-3 pt-3.5'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <Sparkles
              className="me2-bot-composer__spark mt-1 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <textarea
              rows={1}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onFocus={() => setComposerFocused(true)}
              onBlur={() => setComposerFocused(false)}
              onKeyDown={handleKeyDown}
              placeholder={getBotPlaceholder(selectedHelper)}
              aria-label="Message Me2"
              className="me2-bot-composer__caret max-h-36 min-h-[28px] w-full resize-none bg-transparent text-[15px] leading-relaxed text-[#F5F5F5] placeholder-[#A2A2A2] focus:outline-none"
            />
          </div>

 {attachments.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5 pl-6">
 {attachments.map((att) => (
                <span
                  key={att.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#333333] bg-[#161616] px-2.5 py-1 text-xs text-[#F5F5F5]"
                >
                  <span className="max-w-[160px] truncate">{att.filename}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                    }
                    aria-label={`Remove ${att.filename}`}
                    className="text-[#A2A2A2] hover:text-[#F5F5F5] cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="mt-3 flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setOpenMenu((prev) => (prev === 'attach' ? null : 'attach'))
                }
                className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#333333] bg-[#161616] px-2.5 sm:px-3 text-xs font-medium text-[#C4C4C4] transition-colors hover:border-[#414141] hover:bg-[#222222] hover:text-[#F5F5F5] cursor-pointer"
              >
                <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                Attach
              </button>

              <button
                type="button"
                onClick={() =>
                  setOpenMenu((prev) => (prev === 'helpers' ? null : 'helpers'))
                }
                className="me2-bot-composer__chip group inline-flex h-10 items-center gap-1.5 rounded-full border px-2.5 sm:px-3 text-xs font-semibold transition-all hover:brightness-110 active:scale-95 cursor-pointer"
              >
                <HelperAvatar
                  helperId={selectedHelper}
                  size="xs"
                  motion={composerFocused || openMenu === 'helpers' ? 'active' : 'static'}
                />
                <span>{activeHelper.shortLabel}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setOpenMenu((prev) => (prev === 'options' ? null : 'options'))
                }
                className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#333333] bg-[#161616] px-2.5 sm:px-3 text-xs font-medium text-[#C4C4C4] transition-colors hover:border-[#414141] hover:bg-[#222222] hover:text-[#F5F5F5] cursor-pointer"
              >
                <MascotCharacter variant="hex" color="#D98218" className="h-4 w-4" />
                <span>{SAFETY_LABELS[config.safetyMode]}</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled
                aria-label="Voice dictation unavailable in browser"
                title="Voice dictation unavailable in this browser"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#333333] bg-[#161616] text-[#767676] opacity-60 cursor-not-allowed"
              >
                <Mic className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={handleSend}
                disabled={!value.trim() && attachments.length === 0}
                aria-label="Send message"
                className="me2-bot-composer__send inline-flex h-10 w-10 items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <AgentCardModal
        helperId={cardOpen ? selectedHelper : null}
        onClose={() => setCardOpen(false)}
        onSelect={(id) => setSelectedHelper(id)}
      />
    </div>
  );
};
