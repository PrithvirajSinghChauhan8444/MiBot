import React, { useState } from 'react';
import { GripHorizontal } from 'lucide-react';
import { BOX_MIN_SIZES, type ScheduleBoxId } from './scheduleLayoutStorage';

interface ScheduleBoxFrameProps {
  boxId: ScheduleBoxId;
  label: string;
  flexWeight: number;
  isResizing: boolean;
  isDragging: boolean;
  isDropTarget: boolean;
  className?: string;
  onDragStartBox: (id: ScheduleBoxId) => void;
  onDragOverBox: (e: React.DragEvent, id: ScheduleBoxId) => void;
  onDropOnBox: (e: React.DragEvent, id: ScheduleBoxId) => void;
  onDragEndBox: () => void;
  children: React.ReactNode;
}

export const ScheduleBoxFrame: React.FC<ScheduleBoxFrameProps> = ({
  boxId,
  label,
  flexWeight,
  isResizing,
  isDragging,
  isDropTarget,
  className = '',
  onDragStartBox,
  onDragOverBox,
  onDropOnBox,
  onDragEndBox,
  children,
}) => {
  const [dragArmed, setDragArmed] = useState(false);
  const { minHeightPx } = BOX_MIN_SIZES[boxId];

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
      }}
      className={`group/box relative flex min-w-0 flex-col rounded-2xl ${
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
        className="absolute top-1 left-1/2 z-20 inline-flex h-4 -translate-x-1/2 items-center justify-center rounded-full border border-line-subtle bg-surface/90 px-2 text-ink-muted opacity-0 shadow-xs backdrop-blur-xs transition-[opacity,background-color,color,border-color,transform] duration-150 hover:scale-105 hover:border-[var(--route-accent)] hover:text-[var(--route-accent-ink)] group-hover/box:opacity-100 focus-visible:opacity-100 cursor-grab active:cursor-grabbing"
      >
        <GripHorizontal className="h-3 w-3" aria-hidden="true" />
      </button>

      {children}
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
}

export const ScheduleTilingSplitter: React.FC<ScheduleTilingSplitterProps> = ({
  orientation,
  label,
  active,
  atLimit = false,
  className = '',
  onPointerDown,
  onDoubleClick,
}) => {
  const isVertical = orientation === 'vertical';

  return (
    <div
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      title={`${label} · Double-click to reset`}
      onPointerDown={onPointerDown}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDoubleClick();
      }}
      className={`group/splitter flex shrink-0 items-center justify-center select-none ${
        isVertical
          ? 'w-3 cursor-col-resize'
          : 'h-3 cursor-row-resize'
      } ${className}`}
    >
      <span
        className={`me2-schedule-splitter-pill rounded-full ${
          isVertical ? 'h-12 w-1' : 'h-1 w-12'
        } ${
          active
            ? atLimit
              ? 'bg-amber-dot opacity-100 shadow-[0_0_10px_rgba(245,158,11,0.5)] ' +
                (isVertical ? 'scale-y-110 scale-x-125' : 'scale-x-110 scale-y-125')
              : 'bg-[var(--route-accent)] opacity-100 shadow-[0_0_10px_rgba(var(--route-accent-rgb),0.45)] ' +
                (isVertical ? 'scale-y-125 scale-x-110' : 'scale-x-125 scale-y-110')
            : 'bg-line-strong/55 opacity-0 group-hover/splitter:opacity-100 group-hover/splitter:bg-[var(--route-accent)] ' +
              (isVertical
                ? 'group-hover/splitter:scale-y-110'
                : 'group-hover/splitter:scale-x-110')
        }`}
      />
    </div>
  );
};
