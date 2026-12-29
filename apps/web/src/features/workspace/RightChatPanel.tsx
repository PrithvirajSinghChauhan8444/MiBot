import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, X } from 'lucide-react';
import { MascotCharacter } from '../../components/mascot/MascotCharacter';
import { resolveAgentMascotDesign } from '../../components/mascot/mascotPresets';
import { HELPER_MAP } from '../../data/helpers';
import { useWorkspace } from '../../state/WorkspaceContext';
import { AsciiAvatarRing } from './AsciiAvatarRing';
import { CommandComposer } from './CommandComposer';
import { getBotAccent } from './composerBots';
import { ConversationThread } from './ConversationThread';
import './floatingChatTheme.css';

const CHAT_SIZE_STORAGE_KEY = 'me2_floating_chat_size';
const MIN_CHAT_WIDTH = 320;
const MIN_CHAT_HEIGHT = 380;
const MAX_CHAT_WIDTH = 760;
const MAX_CHAT_HEIGHT = 860;
const VIEWPORT_MARGIN = 16;

interface FloatingChatSize {
  width: number;
  height: number;
}

function clampChatSize(size: FloatingChatSize): FloatingChatSize {
  return {
    width: Math.min(Math.max(size.width, MIN_CHAT_WIDTH), MAX_CHAT_WIDTH),
    height: Math.min(Math.max(size.height, MIN_CHAT_HEIGHT), MAX_CHAT_HEIGHT),
  };
}

function readStoredChatSize(): FloatingChatSize | null {
  try {
    const raw = window.localStorage.getItem(CHAT_SIZE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FloatingChatSize>;
    if (
      typeof parsed.width !== 'number' ||
      typeof parsed.height !== 'number' ||
      !Number.isFinite(parsed.width) ||
      !Number.isFinite(parsed.height)
    ) {
      return null;
    }
    return clampChatSize({ width: parsed.width, height: parsed.height });
  } catch (err) {
    console.warn('Unable to read floating chat size:', err);
    return null;
  }
}

export const RightChatPanel: React.FC = () => {
  const {
    config,
    helpers,
    selectedHelper,
    activeSession,
    setActiveRoute,
    setHistoryMode,
    historyMode,
    floatingChatOpen: open,
    setFloatingChatOpen: setOpen,
  } = useWorkspace();
  const panelRef = useRef<HTMLElement | null>(null);
  const resizeOriginRef = useRef<{
    pointerX: number;
    pointerY: number;
    width: number;
    height: number;
  } | null>(null);
  const [chatSize, setChatSize] = useState<FloatingChatSize | null>(readStoredChatSize);

  const activeHelper =
    helpers.find((helper) => helper.id === selectedHelper) ??
    HELPER_MAP[selectedHelper] ??
    HELPER_MAP.auto;
  const activeName =
    config.agentAppearance.perHelper[selectedHelper]?.customName?.trim() ||
    activeHelper.name;
  const activeMascot = resolveAgentMascotDesign(
    config.agentAppearance,
    selectedHelper === 'auto' ? 'manager' : selectedHelper,
    getBotAccent(selectedHelper)
  );

  useEffect(() => {
    if (!chatSize) return;
    try {
      window.localStorage.setItem(CHAT_SIZE_STORAGE_KEY, JSON.stringify(chatSize));
    } catch (err) {
      console.warn('Unable to save floating chat size:', err);
    }
  }, [chatSize]);

  const handleOpenFullChat = () => {
    if (historyMode === 'expanded') {
      setHistoryMode('compact');
    }
    setOpen(false);
    setActiveRoute('home');
  };

  const applyResize = (width: number, height: number) => {
    setChatSize(clampChatSize({ width, height }));
  };

  const handleResizePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const panel = panelRef.current;
    if (!panel) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const rect = panel.getBoundingClientRect();
    resizeOriginRef.current = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      width: rect.width,
      height: rect.height,
    };
  };

  const handleResizePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const origin = resizeOriginRef.current;
    const panel = panelRef.current;
    if (!origin || !panel) return;
    const rect = panel.getBoundingClientRect();
    const maxWidth = Math.min(
      MAX_CHAT_WIDTH,
      Math.max(MIN_CHAT_WIDTH, window.innerWidth - rect.left - VIEWPORT_MARGIN)
    );
    const maxHeight = Math.min(
      MAX_CHAT_HEIGHT,
      Math.max(MIN_CHAT_HEIGHT, window.innerHeight - rect.top - VIEWPORT_MARGIN)
    );
    const width = Math.min(origin.width + event.clientX - origin.pointerX, maxWidth);
    const height = Math.min(origin.height + event.clientY - origin.pointerY, maxHeight);
    applyResize(width, height);
  };

  const handleResizePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!resizeOriginRef.current) return;
    resizeOriginRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleResizeKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const panel = panelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    const step = event.shiftKey ? 24 : 12;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      applyResize(rect.width, rect.height + step);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      applyResize(rect.width, rect.height - step);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      applyResize(rect.width + step, rect.height);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      applyResize(rect.width - step, rect.height);
    }
  };

  if (!open) {
    return null;
  }

  return (
    <aside
      ref={panelRef}
      aria-label="Me2 Assistant floating chat"
      className="me2-floating-chat me2-animate-popover absolute left-4 z-40 flex flex-col overflow-hidden sm:left-6 lg:left-[86px]"
      style={
        chatSize
          ? {
              width: `min(${chatSize.width}px, calc(100% - 2rem))`,
              height: `min(${chatSize.height}px, calc(100% - var(--fc-top-offset) - 1rem))`,
            }
          : undefined
      }
    >
      <div className="me2-floating-chat__controls">
        <button
          type="button"
          onClick={handleOpenFullChat}
          title="Expand to full Home chat"
          aria-label="Expand to full Home chat"
          className="me2-floating-chat__icon-btn"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          title="Minimize chat"
          aria-label="Minimize chat"
          className="me2-floating-chat__icon-btn"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div
        className={`me2-floating-chat__body flex min-h-0 flex-1 flex-col ${
          activeSession ? 'me2-floating-chat__body--session' : ''
        }`}
      >
        {activeSession ? (
          <ConversationThread session={activeSession} compact />
        ) : (
          <div className="me2-floating-chat__empty me2-scroll">
            <div className="me2-floating-chat__hero">
              <div className="me2-floating-chat__avatar">
                <AsciiAvatarRing
                  className="absolute -inset-[20px]"
                  accent="var(--fc-iris)"
                />
                <MascotCharacter
                  variant={activeMascot.shape}
                  color={activeMascot.color}
                  eyes={activeMascot.eyes}
                  className="h-14 w-14"
                />
              </div>
              <h3 className="me2-floating-chat__heading">
                Ask {activeName} from here
              </h3>
              <p className="me2-floating-chat__subtitle">
                Keep working on this tab while chatting with {activeName}.
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="me2-floating-chat__footer shrink-0">
        <CommandComposer compact />
      </div>

      <div
        role="separator"
        aria-label="Resize chat panel"
        aria-orientation="horizontal"
        title="Drag to resize"
        tabIndex={0}
        className="me2-floating-chat__resize-handle"
        onPointerDown={handleResizePointerDown}
        onPointerMove={handleResizePointerMove}
        onPointerUp={handleResizePointerUp}
        onPointerCancel={handleResizePointerUp}
        onKeyDown={handleResizeKeyDown}
      >
        <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
          <path
            d="M11 1 1 11M11 5 5 11"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      </div>
    </aside>
  );
};
