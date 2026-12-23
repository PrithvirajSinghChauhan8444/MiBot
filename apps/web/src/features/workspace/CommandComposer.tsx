import React, { useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  Mic,
  Paperclip,
  Sparkles,
  X,
} from 'lucide-react';
import { USE_MOCKS } from '../../api/client';
import { HelperAvatar } from '../../components/ui/HelperAvatar';
import { MascotCharacter } from '../../components/mascot/MascotCharacter';
import { HELPER_MAP } from '../../data/helpers';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { HelperId } from '../../types/agent';
import type { ComposerAttachment } from '../../types/chat';
import type { SafetyMode } from '../../types/config';
import { AgentCarousel } from './AgentCarousel';
import {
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const carouselBotIds = enabledHelpers.some((h) => h.id === selectedHelper)
    ? enabledHelpers.map((h) => h.id as HelperId)
    : [...enabledHelpers.map((h) => h.id as HelperId), selectedHelper];

  return (
    <div
      className={
        compact
          ? 'px-3 pb-3 pt-1.5'
          : 'px-4 pb-4 pt-[92px] sm:px-8 sm:pb-6 sm:pt-[116px]'
      }
    >
      <div
        className={`me2-bot-arena relative mx-auto ${compact ? 'w-full' : 'max-w-[780px]'}`}
        style={{ '--bot-accent': activeAccent } as React.CSSProperties}
      >
        {!compact && (
          <div className="me2-bot-dockwrap pointer-events-none absolute bottom-full right-0 z-10 flex flex-col items-end sm:-right-[100px]">
            <div className="pointer-events-auto translate-y-[74px] pr-1 sm:translate-y-[100px]">
              <AgentCarousel
                helperIds={carouselBotIds}
                selectedHelper={selectedHelper}
                onSelect={(id) => setSelectedHelper(id)}
              />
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
    </div>
  );
};
