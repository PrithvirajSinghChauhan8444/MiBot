import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowUp,
  Check,
  ChevronDown,
  Mic,
  Paperclip,
  ShieldCheck,
  Square,
  X,
} from 'lucide-react';
import { springOrInstant, SPRING_SMOOTH, SPRING_SNAPPY } from '../../lib/motion';
import { USE_MOCKS } from '../../api/client';
import { HelperAvatar } from '../../components/ui/HelperAvatar';
import { MascotCharacter } from '../../components/mascot/MascotCharacter';
import { resolveAgentMascotDesign } from '../../components/mascot/mascotPresets';
import { HELPER_MAP } from '../../data/helpers';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { HelperId } from '../../types/agent';
import type { ComposerAttachment } from '../../types/chat';
import type { SafetyMode } from '../../types/config';
import {
  getBotAccent,
  getBotPlaceholder,
} from './composerBots';
import { VoiceActivityPill } from './VoiceActivityPill';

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

interface AgentMention {
  query: string;
  start: number;
  end: number;
}

function getAgentMention(value: string, caret: number): AgentMention | null {
  const beforeCaret = value.slice(0, caret);
  const match = beforeCaret.match(/(^|\s)@([\w-]*)$/);
  if (!match) return null;
  const query = match[2] ?? '';
  const start = caret - query.length - 1;
  return { query, start, end: caret };
}

function matchesAgentMention(
  helper: { id: string; handle: string; name: string; shortLabel: string },
  query: string
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const handle = helper.handle.toLowerCase().replace(/^@/, '');
  return (
    helper.id.toLowerCase().includes(q) ||
    handle.includes(q) ||
    helper.name.toLowerCase().includes(q) ||
    helper.shortLabel.toLowerCase().includes(q)
  );
}

function attachmentKind(file: File): ComposerAttachment['kind'] {
  const type = (file.type || '').toLowerCase();
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('video/')) return 'video';
  if (type.startsWith('audio/')) return 'audio';
  const name = file.name.toLowerCase();
  if (/\.(png|jpe?g|gif|webp|bmp|svg|heic|heif|avif)$/.test(name)) return 'image';
  if (/\.(mp4|webm|mov|mkv|avi)$/.test(name)) return 'video';
  if (/\.(mp3|wav|ogg|m4a|aac|flac)$/.test(name)) return 'audio';
  return 'file';
}

function createComposerAttachment(file: File): ComposerAttachment {
  const kind = attachmentKind(file);
  const previewUrl =
    kind === 'image' || kind === 'video' ? URL.createObjectURL(file) : undefined;
  return {
    id: `file-${file.name}-${file.size}-${file.lastModified}`,
    filename: file.name,
    file,
    previewUrl,
    mimeType: file.type || undefined,
    kind,
  };
}

function revokeAttachmentPreviews(items: ComposerAttachment[]) {
  for (const item of items) {
    if (item.previewUrl?.startsWith('blob:')) URL.revokeObjectURL(item.previewUrl);
  }
}

interface CommandComposerProps {
  compact?: boolean;
}

export const CommandComposer: React.FC<CommandComposerProps> = ({
  compact = false,
}) => {
  const {
    submitPrompt,
    cancelTurn,
    activeSession,
    helpers,
    selectedHelper,
    setSelectedHelper,
    config,
    setSafetyMode,
    setActiveRoute,
    setConfigTab,
    speechSettings,
    updateSpeechSettings,
    voice,
  } = useWorkspace();

  const prefersReducedMotion = useReducedMotion();
  const popoverTransition = springOrInstant(prefersReducedMotion, SPRING_SMOOTH);
  const [value, setValue] = useState('');
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const [composerFocused, setComposerFocused] = useState(false);
  const [openMenu, setOpenMenu] = useState<'attach' | 'helpers' | 'options' | null>(null);
  const [mention, setMention] = useState<AgentMention | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [value]);

  const enabledHelpers = helpers.filter((h) => h.enabled);
  const activeHelper =
    helpers.find((h) => h.id === selectedHelper) ??
    HELPER_MAP[selectedHelper] ??
    HELPER_MAP.auto;
  const activeMascot = resolveAgentMascotDesign(
    config.agentAppearance,
    selectedHelper,
    getBotAccent(selectedHelper)
  );
  const activeAccent = activeMascot.color;
  const voiceVisible = voice.status !== 'idle' || voice.liveMode;
  const voiceNotice = voice.error ?? voice.hint;
  const sttEnabled = speechSettings.sttEnabled !== false;

  const mentionMatches = useMemo(() => {
    if (!mention) return [];
    return enabledHelpers.filter((helper) => matchesAgentMention(helper, mention.query));
  }, [enabledHelpers, mention]);

  const activeMentionIndex =
    mentionMatches.length === 0 ? 0 : Math.min(mentionIndex, mentionMatches.length - 1);

  const updateMention = (nextValue: string, caret: number) => {
    const nextMention = getAgentMention(nextValue, caret);
    if (!nextMention) {
      setMention(null);
      setMentionIndex(0);
      return;
    }
    setMention((prev) => {
      if (!prev || prev.query !== nextMention.query || prev.start !== nextMention.start) {
        setMentionIndex(0);
      }
      return nextMention;
    });
  };

  const applyMention = (helperId: HelperId) => {
    if (!mention) return;
    const before = value.slice(0, mention.start);
    const after = value.slice(mention.end);
    const nextValue = `${before}${after}`.replace(/^\s{2,}/g, ' ');
    const trimmedStart = mention.start === 0 ? nextValue.replace(/^\s+/, '') : nextValue;
    setValue(trimmedStart);
    setSelectedHelper(helperId);
    setMention(null);
    setMentionIndex(0);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      const pos = Math.min(before.length, trimmedStart.length);
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  };

  const handleSend = () => {
    if (!value.trim() && attachments.length === 0) return;
    submitPrompt(value, selectedHelper, attachments);
    setValue('');
    revokeAttachmentPreviews(attachments);
    setAttachments([]);
    setOpenMenu(null);
    setMention(null);
    setMentionIndex(0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mention && mentionMatches.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setMentionIndex((prev) => (prev + 1) % mentionMatches.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setMentionIndex((prev) => (prev - 1 + mentionMatches.length) % mentionMatches.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const chosen = mentionMatches[activeMentionIndex];
        if (chosen) applyMention(chosen.id as HelperId);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setMention(null);
        setMentionIndex(0);
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handlePickFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const picked: ComposerAttachment[] = Array.from(files).map((file) =>
      createComposerAttachment(file)
    );
    setAttachments((prev) => {
      const seen = new Set(prev.map((item) => item.id));
      const next = [...prev];
      const discarded: ComposerAttachment[] = [];
      for (const item of picked) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          next.push(item);
        } else {
          discarded.push(item);
        }
      }
      if (discarded.length > 0) revokeAttachmentPreviews(discarded);
      return next;
    });
    e.target.value = '';
    setOpenMenu(null);
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) revokeAttachmentPreviews([target]);
      return prev.filter((item) => item.id !== id);
    });
  };

  const toggleSampleAttachment = (name: string) => {
    const sampleId = `sample-${name}`;
    setAttachments((prev) =>
      prev.some((item) => item.id === sampleId)
        ? prev.filter((item) => item.id !== sampleId)
        : [...prev, { id: sampleId, filename: name, kind: 'file' }]
    );
  };

  return (
    <div
      className={
        compact
          ? 'px-3 pb-3 pt-1.5'
          : 'px-4 pb-4 pt-3 sm:px-8 sm:pb-6 sm:pt-4'
      }
    >
      <div
        className={`me2-bot-arena relative mx-auto ${compact ? 'w-full' : 'max-w-[880px]'}`}
        style={{ '--bot-accent': activeAccent } as React.CSSProperties}
      >
 {/* Popover Menus (anchored above composer so never clipped) */}
        <AnimatePresence initial={false}>
        {openMenu === 'attach' && (
          <motion.div
            key="attach-menu"
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.96 }}
            transition={popoverTransition}
            style={{ transformOrigin: 'bottom left' }}
            className="me2-surface-popover absolute bottom-full left-0 z-30 mb-2 w-72 rounded-2xl border p-3"
          >
            <div className="flex items-center justify-between pb-2 text-xs font-semibold text-ink">
              <span>Attach files for Me2</span>
              <button
                type="button"
                onClick={() => setOpenMenu(null)}
                aria-label="Close attach menu"
                className="me2-pressable rounded-md p-0.5 text-ink-muted hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="me2-pressable-soft flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong bg-surface-card px-3 py-2 text-xs font-medium text-ink hover:bg-surface-muted cursor-pointer"
            >
              <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
              Choose from computer
            </button>
 {USE_MOCKS && (
              <>
                <div className="mt-2 mb-1.5 text-[11px] font-medium text-ink-muted">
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
                        className="me2-pressable-soft flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-ink hover:bg-surface-card cursor-pointer"
                      >
                        <span className="truncate">{file}</span>
 {picked && <Check className="h-3.5 w-3.5 text-emerald-ink" />}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </motion.div>
        )}
        </AnimatePresence>

        <AnimatePresence initial={false}>
        {openMenu === 'helpers' && (
          <motion.div
            key="helpers-menu"
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.96 }}
            transition={popoverTransition}
            style={{ transformOrigin: 'bottom left' }}
            className="me2-surface-popover absolute bottom-full left-0 z-30 mb-2 w-80 max-w-full rounded-2xl border p-2.5 sm:left-12"
          >
            <div className="flex items-center justify-between px-2 pb-2 text-xs font-semibold text-ink">
              <span>Choose who handles this</span>
              <button
                type="button"
                onClick={() => setOpenMenu(null)}
                aria-label="Close helper selector"
                className="me2-pressable rounded-md p-0.5 text-ink-muted hover:bg-surface-muted cursor-pointer"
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
                    className={`me2-pressable-soft group flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left cursor-pointer ${
                      active ? 'bg-surface-muted' : 'hover:bg-surface-card'
                    }`}
                    style={
                      active
                        ? {
                            backgroundColor:
                              'color-mix(in srgb, var(--bot-accent) 14%, var(--me2-surface-solid))',
                          }
                        : undefined
                    }
                  >
                    <HelperAvatar helperId={helper.id} size="sm" animated={active} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-ink">
 {helper.name}
                        </span>
 {active && (
                          <Check className="h-3.5 w-3.5 text-ink" />
                        )}
                      </div>
                      <p className="truncate text-[11px] text-ink-muted">
 {helper.tagline}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
        </AnimatePresence>

        <AnimatePresence initial={false}>
        {openMenu === 'options' && (
          <motion.div
            key="options-menu"
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.96 }}
            transition={popoverTransition}
            style={{ transformOrigin: 'bottom left' }}
            className="me2-surface-popover absolute bottom-full left-0 z-30 mb-2 w-72 max-w-full rounded-2xl border p-3 sm:left-28"
          >
            <div className="flex items-center justify-between pb-2 text-xs font-semibold text-ink">
              <span>Safety & execution mode</span>
              <button
                type="button"
                onClick={() => setOpenMenu(null)}
                aria-label="Close options"
                className="me2-pressable rounded-md p-0.5 text-ink-muted hover:bg-surface-muted cursor-pointer"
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
                  className={`me2-pressable-soft w-full rounded-xl border px-3 py-2 text-left cursor-pointer ${
                    config.safetyMode === mode.id
                      ? 'border-[var(--route-accent)] bg-surface-card'
                      : 'border-line hover:bg-surface-card'
                  }`}
                >
                  <div className="text-xs font-semibold text-ink">
 {mode.title}
                  </div>
                  <div className="text-[11px] text-ink-muted">{mode.desc}</div>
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
              className="me2-pressable-soft mt-2.5 w-full rounded-lg py-1.5 text-center text-xs font-medium text-[var(--route-accent-ink)] hover:bg-[var(--route-accent-soft)] cursor-pointer"
            >
              Open full safety settings →
            </button>
          </motion.div>
        )}
        </AnimatePresence>

        {mention && mentionMatches.length > 0 && (
          <div className="me2-surface-popover me2-animate-popover absolute bottom-full left-0 z-30 mb-2 w-full max-w-[420px] rounded-2xl border p-2">
            <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
              Agents
            </div>
            <div className="max-h-64 space-y-1 overflow-y-auto me2-scroll">
              {mentionMatches.map((helper, index) => {
                const active = index === activeMentionIndex;
                return (
                  <button
                    key={helper.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyMention(helper.id as HelperId)}
                    className={`me2-pressable-soft flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left cursor-pointer ${
                      active ? 'bg-surface-muted' : 'hover:bg-surface-card'
                    }`}
                    style={
                      active
                        ? {
                            backgroundColor:
                              'color-mix(in srgb, var(--bot-accent) 14%, var(--me2-surface-solid))',
                          }
                        : undefined
                    }
                  >
                    <HelperAvatar helperId={helper.id} size="sm" animated={active} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-ink">{helper.name}</span>
                        <span className="rounded-md bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
                          {helper.handle}
                        </span>
                      </div>
                      <p className="truncate text-[11px] text-ink-muted">{helper.tagline}</p>
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="mt-1.5 border-t border-line px-2 pt-1.5 text-[10px] text-ink-faint">
              ↑↓ to navigate · Enter to select · Esc to dismiss
            </div>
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
            compact ? 'me2-bot-composer--compact' : ''
          }`}
        >
          <div className="me2-composer__field">
            <textarea
              ref={textareaRef}
              rows={1}
              value={value}
              onChange={(e) => {
                const next = e.target.value;
                const caret = e.target.selectionStart ?? next.length;
                setValue(next);
                updateMention(next, caret);
              }}
              onSelect={(e) => {
                const el = e.currentTarget;
                updateMention(el.value, el.selectionStart ?? el.value.length);
              }}
              onFocus={() => {
                setComposerFocused(true);
                const el = textareaRef.current;
                if (el) updateMention(el.value, el.selectionStart ?? el.value.length);
              }}
              onBlur={() => {
                setComposerFocused(false);
                window.setTimeout(() => {
                  setMention(null);
                  setMentionIndex(0);
                }, 120);
              }}
              onKeyDown={handleKeyDown}
              placeholder={getBotPlaceholder(selectedHelper, activeHelper.name)}
              aria-label="Message Me2"
              className="me2-bot-composer__caret max-h-36 min-h-[28px] w-full resize-none overflow-y-auto bg-transparent text-[15px] leading-relaxed text-ink placeholder:text-ink-muted focus:outline-none"
            />
          </div>

          <AnimatePresence initial={false}>
            {attachments.length > 0 && (
              <motion.div
                key="attachments"
                initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                transition={popoverTransition}
                className="overflow-hidden"
              >
                <div className="me2-composer__attachments">
                  <AnimatePresence initial={false}>
                    {attachments.map((att) => {
                      const isImage = att.kind === 'image' && !!att.previewUrl;
                      const isVideo = att.kind === 'video' && !!att.previewUrl;
                      if (isImage || isVideo) {
                        return (
                          <motion.div
                            key={att.id}
                            layout
                            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.8 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.8 }}
                            transition={springOrInstant(prefersReducedMotion, SPRING_SNAPPY)}
                            className="group relative overflow-hidden rounded-xl border border-line bg-surface-card"
                          >
                            {isImage ? (
                              <img
                                src={att.previewUrl}
                                alt={att.filename}
                                className="h-20 w-20 object-cover"
                                loading="lazy"
                              />
                            ) : (
                              <video
                                src={att.previewUrl}
                                className="h-20 w-20 object-cover"
                                preload="metadata"
                                muted
                              />
                            )}
                            <div className="absolute inset-x-0 bottom-0 bg-black/45 px-1.5 py-1">
                              <p className="truncate text-[10px] font-medium text-white">{att.filename}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeAttachment(att.id)}
                              aria-label={`Remove ${att.filename}`}
                              className="me2-pressable absolute right-1 top-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/75 cursor-pointer"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </motion.div>
                        );
                      }

                      return (
                        <motion.span
                          key={att.id}
                          layout
                          initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.85 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.85 }}
                          transition={springOrInstant(prefersReducedMotion, SPRING_SNAPPY)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-card px-2.5 py-1 text-xs text-ink"
                        >
                          <Paperclip className="h-3 w-3 shrink-0 text-ink-muted" aria-hidden="true" />
                          <span className="max-w-[160px] truncate">{att.filename}</span>
                          <button
                            type="button"
                            onClick={() => removeAttachment(att.id)}
                            aria-label={`Remove ${att.filename}`}
                            className="me2-pressable rounded p-0.5 text-ink-muted hover:text-ink cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </motion.span>
                      );
                    })}
                  </AnimatePresence>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="me2-composer__toolbar">
            <div className="me2-composer__tools me2-composer__tools--left">
              <button
                type="button"
                onClick={() =>
                  setOpenMenu((prev) => (prev === 'attach' ? null : 'attach'))
                }
                aria-label="Attach files"
                title="Attach files"
                className="me2-composer-tool me2-composer-icon-btn me2-pressable"
              >
                <Paperclip className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() =>
                  setOpenMenu((prev) => (prev === 'helpers' ? null : 'helpers'))
                }
                className="me2-bot-composer__chip me2-composer-pill me2-composer-pill--helper me2-pressable"
                aria-haspopup="menu"
                aria-expanded={openMenu === 'helpers'}
              >
                <MascotCharacter
                  variant={activeMascot.shape}
                  color={activeMascot.color}
                  eyes={activeMascot.eyes}
                  isActive={composerFocused || openMenu === 'helpers'}
                  className="h-4 w-4 shrink-0"
                />
                <span>{activeHelper.shortLabel}</span>
                <ChevronDown className="me2-composer-pill__chevron h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() =>
                  setOpenMenu((prev) => (prev === 'options' ? null : 'options'))
                }
                className="me2-composer-tool me2-composer-pill me2-composer-pill--safety me2-pressable"
                aria-haspopup="menu"
                aria-expanded={openMenu === 'options'}
              >
                <ShieldCheck className="me2-composer-pill__safety-icon h-3.5 w-3.5" aria-hidden="true" />
                <span>{SAFETY_LABELS[config.safetyMode]}</span>
                <ChevronDown className="me2-composer-pill__chevron h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="me2-composer__tools me2-composer__tools--right">
              <AnimatePresence initial={false}>
                {voiceVisible && (
                  <VoiceActivityPill
                    key="voice-activity"
                    status={voice.status}
                    liveMode={voice.liveMode}
                    levelsRef={voice.levelsRef}
                  />
                )}
              </AnimatePresence>
              {voiceNotice && (
                <span
                  className={`hidden max-w-[150px] truncate text-[10px] sm:inline-block ${
                    voice.error ? 'text-red-600' : 'text-ink-muted'
                  }`}
                  title={voiceNotice}
                >
                  {voiceNotice}
                </span>
              )}
              <div
                className={`me2-voice-dock${
                  !sttEnabled ? ' me2-voice-dock--muted' : ''
                }`}
                role="group"
                aria-label="Voice controls"
              >
                <button
                  type="button"
                  onClick={() => voice.toggleLiveMode()}
                  disabled={!voice.supported || !sttEnabled}
                  aria-pressed={voice.liveMode}
                  aria-label={
                    voice.liveMode
                      ? 'Stop live voice conversation'
                      : 'Start live voice conversation'
                  }
                  title={
                    !sttEnabled
                      ? 'Voice input (STT) is turned off'
                      : !voice.supported
                        ? 'Voice capture is not supported in this browser'
                        : voice.liveMode
                          ? 'Stop live voice conversation'
                          : 'Start live voice conversation (Gemini Live audio-to-audio)'
                  }
                  className={`me2-voice-dock__btn me2-voice-dock__btn--live me2-voice-live-btn ${
                    voice.liveMode ? `me2-voice-live-btn--${voice.status}` : ''
                  }`}
                >
                  <span className="me2-voice-live-btn__dot" aria-hidden="true" />
                  <span className="me2-voice-dock__label">Live</span>
                </button>
                <span className="me2-voice-dock__divider" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => voice.togglePushToTalk()}
                  disabled={!voice.supported || voice.liveMode || !sttEnabled}
                  aria-label={
                    voice.status === 'listening'
                      ? 'Stop voice recording'
                      : voice.status === 'connecting'
                        ? 'Opening microphone'
                        : 'Push to talk'
                  }
                  title={
                    !sttEnabled
                      ? 'Voice input (STT) is turned off'
                      : !voice.supported
                        ? 'Voice capture is not supported in this browser'
                        : voice.liveMode
                          ? 'Live voice is active'
                          : voice.status === 'listening'
                            ? 'Stop recording and transcribe'
                            : voice.status === 'connecting'
                              ? 'Opening microphone…'
                              : 'Push to talk (local STT)'
                  }
                  className={`me2-voice-dock__btn me2-voice-dock__mic me2-voice-mic-btn ${
                    voice.status === 'listening' && !voice.liveMode
                      ? 'me2-voice-mic-btn--listening'
                      : ''
                  }`}
                >
                  <Mic className="h-4 w-4" />
                </button>
              </div>

              <AnimatePresence initial={false} mode="popLayout">
                {activeSession?.inFlight ? (
                  <motion.button
                    key="cancel"
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      cancelTurn(activeSession.id);
                    }}
                    aria-label="Cancel turn"
                    title="Cancel the running turn"
                    initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.6, rotate: -20 }}
                    animate={{ opacity: 1, scale: 1, rotate: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
                    transition={springOrInstant(prefersReducedMotion, SPRING_SNAPPY)}
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
                    className="me2-composer-cancel inline-flex items-center justify-center rounded-full"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                  </motion.button>
                ) : (
                  <motion.button
                    key="send"
                    type="button"
                    onClick={handleSend}
                    disabled={!value.trim() && attachments.length === 0}
                    aria-label="Send message"
                    initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.6, rotate: 20 }}
                    animate={{ opacity: 1, scale: 1, rotate: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
                    transition={springOrInstant(prefersReducedMotion, SPRING_SNAPPY)}
                    whileTap={
                      !value.trim() && attachments.length === 0
                        ? undefined
                        : prefersReducedMotion
                          ? undefined
                          : { scale: 0.88 }
                    }
                    className="me2-bot-composer__send me2-pressable inline-flex items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </motion.button>
                )}
              </AnimatePresence>

              <button
                type="button"
                onClick={() => updateSpeechSettings({ sttEnabled: !sttEnabled })}
                aria-pressed={sttEnabled}
                aria-label={
                  sttEnabled
                    ? 'Turn off voice input (STT)'
                    : 'Turn on voice input (STT)'
                }
                title={
                  sttEnabled
                    ? 'Voice input (STT) is on — click to turn off microphone/live listening'
                    : 'Voice input (STT) is off — click to enable microphone/live listening'
                }
                className={`me2-composer-stt me2-pressable${
                  sttEnabled ? '' : ' me2-composer-stt--off'
                }`}
              >
                <span className="me2-composer-stt__dot" aria-hidden="true" />
                <span className="me2-composer-stt__label">
                  {sttEnabled ? 'STT' : 'Off'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
