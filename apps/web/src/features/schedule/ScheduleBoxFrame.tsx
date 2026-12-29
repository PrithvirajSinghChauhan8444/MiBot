import React, { useState } from 'react';
import { GripHorizontal } from 'lucide-react';
import { BOX_MIN_SIZES, type ScheduleBoxId } from './scheduleLayoutStorage';
import type { ScheduleDropZone } from './scheduleTilingTree';

export type ScheduleCorner = 'nw' | 'ne' | 'sw' | 'se';

export interface CornerResizeEdges {
  top?: boolean;
  bottom?: boolean;
  left?: boolean;
  right?: boolean;
}

interface ScheduleBoxFrameProps {
  boxId: ScheduleBoxId;
  label: string;
  flexWeight: number;
  isResizing: boolean;
  isDragging: boolean;
  isDropTarget: boolean;
  dropZone?: ScheduleDropZone | null;
  activeCorner?: ScheduleCorner | null;
  cornerEdges?: CornerResizeEdges;
  className?: string;
  onDragStartBox: (id: ScheduleBoxId) => void;
  onDragOverBox: (e: React.DragEvent, id: ScheduleBoxId) => void;
  onDropOnBox: (e: React.DragEvent, id: ScheduleBoxId) => void;
  onDragEndBox: () => void;
  onCornerPointerDown?: (
    e: React.PointerEvent<HTMLDivElement>,
    corner: ScheduleCorner
  ) => void;
  children: React.ReactNode;
}

const CORNER_META: {
  id: ScheduleCorner;
  posClass: string;
  cursorClass: string;
  borderClass: string;
  requires: (edges: CornerResizeEdges) => boolean;
}[] = [
  {
    id: 'nw',
    posClass: 'top-0 left-0',
    cursorClass: 'cursor-nwse-resize',
    borderClass:
      'top-2.5 left-2.5 rounded-tl-[10px] border-t-2 border-l-2',
    requires: (e) => Boolean(e.top || e.left),
  },
  {
    id: 'ne',
    posClass: 'top-0 right-0',
    cursorClass: 'cursor-nesw-resize',
    borderClass:
      'top-2.5 right-2.5 rounded-tr-[10px] border-t-2 border-r-2',
    requires: (e) => Boolean(e.top || e.right),
  },
  {
    id: 'sw',
    posClass: 'bottom-0 left-0',
    cursorClass: 'cursor-nesw-resize',
    borderClass:
      'bottom-2.5 left-2.5 rounded-bl-[10px] border-b-2 border-l-2',
    requires: (e) => Boolean(e.bottom || e.left),
  },
  {
    id: 'se',
    posClass: 'bottom-0 right-0',
    cursorClass: 'cursor-nwse-resize',
    borderClass:
      'bottom-2.5 right-2.5 rounded-br-[10px] border-b-2 border-r-2',
    requires: (e) => Boolean(e.bottom || e.right),
  },
];

export const ScheduleBoxFrame: React.FC<ScheduleBoxFrameProps> = ({
  boxId,
  label,
  flexWeight,
  isResizing,
  isDragging,
  isDropTarget,
  dropZone = null,
  activeCorner = null,
  cornerEdges,
  className = '',
  onDragStartBox,
  onDragOverBox,
  onDropOnBox,
  onDragEndBox,
  onCornerPointerDown,
  children,
}) => {
  const [dragArmed, setDragArmed] = useState(false);
  const { minHeightPx, minWidthPx } = BOX_MIN_SIZES[boxId];

  return (
    <div
      data-box-id={boxId}
      draggable={dragArmed}
      onDragStart={(e) => {
        if (!dragArmed) {
          e.preventDefault();
          return;
        }
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', boxId);
        onDragStartBox(boxId);
      }}
      onDragOver={(e) => onDragOverBox(e, boxId)}
      onDrop={(e) => {
        setDragArmed(false);
        onDropOnBox(e, boxId);
      }}
      onDragEnd={() => {
        setDragArmed(false);
        onDragEndBox();
      }}
      style={{
        flexGrow: flexWeight,
        flexShrink: 1,
        flexBasis: '0%',
        minHeight: `${minHeightPx}px`,
        minWidth: `min(100%, ${minWidthPx}px)`,
      }}
      className={`group/box relative flex flex-col overflow-hidden rounded-[20px] ${
        isResizing ? 'select-none' : 'me2-schedule-pane-elastic'
      } ${isDragging ? 'opacity-50 scale-[0.985]' : ''} ${
        isDropTarget
          ? 'ring-2 ring-[var(--route-accent)] ring-offset-1 ring-offset-transparent'
          : ''
      } ${className}`}
    >
      {/* Top-center drag handle to rearrange */}
      <button
        type="button"
        aria-label={`Drag to rearrange ${label}`}
        title={`Drag to rearrange ${label}`}
        onPointerDown={() => setDragArmed(true)}
        onPointerUp={() => setDragArmed(false)}
        onBlur={() => setDragArmed(false)}
        className="absolute top-1 left-1/2 z-20 inline-flex h-4 -translate-x-1/2 touch-none items-center justify-center rounded-full border border-line-subtle bg-surface/90 px-2 text-ink-muted opacity-0 shadow-xs backdrop-blur-xs hover:scale-105 hover:border-[var(--route-accent)] hover:text-[var(--route-accent-ink)] group-hover/box:opacity-100 focus-visible:opacity-100 cursor-grab active:cursor-grabbing"
      >
        <GripHorizontal className="h-3 w-3" aria-hidden="true" />
      </button>

      {dropZone && (
        <div
          aria-hidden="true"
          className="me2-schedule-drop-overlay pointer-events-none absolute inset-0 z-40 overflow-hidden rounded-[20px]"
        >
          <span
            className={`me2-schedule-drop-preview me2-schedule-drop-preview--${dropZone}`}
          >
            <span className="me2-schedule-drop-preview__label">
              {dropZone === 'center'
                ? 'Swap'
                : dropZone === 'left'
                  ? 'Split left'
                  : dropZone === 'right'
                    ? 'Split right'
                    : dropZone === 'top'
                      ? 'Split up'
                      : 'Split down'}
            </span>
          </span>
        </div>
      )}

      {children}

      {/* Corner resize handles (desktop lg+) */}
      {onCornerPointerDown &&
        cornerEdges &&
        CORNER_META.map((corner) => {
          if (!corner.requires(cornerEdges)) return null;
          const isActive = activeCorner === corner.id;
          return (
            <div
              key={corner.id}
              aria-label={`Resize ${label} from ${corner.id} corner`}
              title="Drag corner to resize"
              onPointerDown={(e) => onCornerPointerDown(e, corner.id)}
              className={`group/corner absolute z-30 hidden h-4 w-4 touch-none select-none lg:block ${corner.posClass} ${corner.cursorClass}`}
            >
              <span
                className={`me2-schedule-splitter-pill pointer-events-none absolute h-3 w-3 ${corner.borderClass} ${
                  isActive
                    ? 'scale-125 border-[var(--route-accent)] opacity-100'
                    : 'border-line-strong/70 opacity-0 group-hover/box:opacity-80 group-hover/corner:scale-125 group-hover/corner:border-[var(--route-accent)] group-hover/corner:opacity-100'
                }`}
              />
            </div>
          );
        })}
    </div>
  );
};

interface ScheduleTilingSplitterProps {
  orientation: 'horizontal' | 'vertical';
  label: string;
  active: boolean;
  atLimit?: boolean;
  className?: string;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onDoubleClick: () => void;
  onKeyStep?: (direction: -1 | 1) => void;
}

export const ScheduleTilingSplitter: React.FC<ScheduleTilingSplitterProps> = ({
  orientation,
  label,
  active,
  atLimit = false,
  className = '',
  onPointerDown,
  onDoubleClick,
  onKeyStep,
}) => {
  const isVertical = orientation === 'vertical';

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!onKeyStep) return;
    let direction: -1 | 1 | null = null;
    if (isVertical && event.key === 'ArrowLeft') direction = -1;
    else if (isVertical && event.key === 'ArrowRight') direction = 1;
    else if (!isVertical && event.key === 'ArrowUp') direction = -1;
    else if (!isVertical && event.key === 'ArrowDown') direction = 1;
    if (direction === null) return;
    event.preventDefault();
    onKeyStep(direction);
  };

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation={orientation}
      aria-label={label}
      title={`${label} · Drag or use arrow keys · Double-click to reset`}
      onPointerDown={onPointerDown}
      onKeyDown={handleKeyDown}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDoubleClick();
      }}
      className={`group/splitter flex shrink-0 touch-none items-center justify-center rounded-md outline-none select-none ${
        isVertical ? 'w-3 cursor-col-resize' : 'h-3 cursor-row-resize'
      } ${className}`}
    >
      <span
        className={`me2-schedule-splitter-pill rounded-full ${
          isVertical ? 'h-12 w-1' : 'h-1 w-12'
        } ${
          active
            ? atLimit
              ? 'bg-amber-dot opacity-100 shadow-[0_0_10px_rgba(169,127,214,0.5)] ' +
                (isVertical
                  ? 'scale-y-110 scale-x-125'
                  : 'scale-x-110 scale-y-125')
              : 'bg-[var(--route-accent)] opacity-100 shadow-[0_0_10px_rgba(var(--route-accent-rgb),0.45)] ' +
                (isVertical
                  ? 'scale-y-125 scale-x-110'
                  : 'scale-x-125 scale-y-110')
            : 'bg-line-strong/55 opacity-0 group-hover/splitter:opacity-100 group-hover/splitter:bg-[var(--route-accent)] group-focus-visible/splitter:opacity-100 group-focus-visible/splitter:bg-[var(--route-accent)] ' +
              (isVertical
                ? 'group-hover/splitter:scale-y-110 group-focus-visible/splitter:scale-y-110'
                : 'group-hover/splitter:scale-x-110 group-focus-visible/splitter:scale-x-110')
        }`}
      />
    </div>
  );
};
