import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface ScheduleSelectOption<T extends string> {
  value: T;
  label: string;
}

interface ScheduleSelectProps<T extends string> {
  value: T;
  options: readonly ScheduleSelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  title?: string;
  className?: string;
  align?: 'start' | 'end';
  disabled?: boolean;
}

interface MenuPosition {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
  minWidth: number;
  placement: 'top' | 'bottom';
}

const MENU_CLOSE_MS = 150;
const MENU_ITEM_HEIGHT = 34;

/**
 * Accessible anchored dropdown for the schedule page. Tracks keyboard focus on
 * the trigger, supports arrow navigation, closes on outside pointer-down, and
 * reverses smoothly when reopened mid-close. Renders in a portal so menus are
 * never clipped by scrollable or overflow-hidden cards.
 */
export function ScheduleSelect<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  title,
  className = '',
  align = 'end',
  disabled = false,
}: ScheduleSelectProps<T>) {
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [menuPosition, setMenuPosition] = useState<MenuPosition | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const listId = useId();

  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value)
  );
  const selectedOption = options[selectedIndex];

  const measureMenu = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const estimatedHeight = options.length * MENU_ITEM_HEIGHT + 12;
    const openUp =
      rect.bottom + estimatedHeight + 10 > window.innerHeight &&
      rect.top - estimatedHeight - 10 > 0;
    setMenuPosition({
      top: openUp ? undefined : Math.round(rect.bottom + 6),
      bottom: openUp
        ? Math.round(window.innerHeight - rect.top + 6)
        : undefined,
      left: align === 'start' ? Math.round(rect.left) : undefined,
      right:
        align === 'end' ? Math.round(window.innerWidth - rect.right) : undefined,
      minWidth: Math.round(rect.width),
      placement: openUp ? 'top' : 'bottom',
    });
  }, [align, options.length]);

  const openMenu = useCallback(() => {
    if (disabled) return;
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    setActiveIndex(selectedIndex);
    measureMenu();
    setMounted(true);
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      setVisible(true);
    });
  }, [disabled, measureMenu, selectedIndex]);

  const closeMenu = useCallback((refocusTrigger = false) => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setVisible(false);
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      setMounted(false);
      closeTimer.current = null;
    }, MENU_CLOSE_MS);
    if (refocusTrigger) triggerRef.current?.focus();
  }, []);

  const selectOption = useCallback(
    (option: ScheduleSelectOption<T>) => {
      onChange(option.value);
      closeMenu(true);
    },
    [closeMenu, onChange]
  );

  useLayoutEffect(
    () => () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    },
    []
  );

  useEffect(() => {
    if (!visible) return;
    const handleOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      closeMenu(false);
    };
    const handleDismiss = () => closeMenu(false);
    document.addEventListener('pointerdown', handleOutside, true);
    window.addEventListener('resize', handleDismiss);
    window.addEventListener('scroll', handleDismiss, true);
    return () => {
      document.removeEventListener('pointerdown', handleOutside, true);
      window.removeEventListener('resize', handleDismiss);
      window.removeEventListener('scroll', handleDismiss, true);
    };
  }, [closeMenu, visible]);

  const handleTriggerKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>
  ) => {
    const { key } = event;
    if (!visible) {
      if (
        key === 'ArrowDown' ||
        key === 'ArrowUp' ||
        key === 'Enter' ||
        key === ' '
      ) {
        event.preventDefault();
        openMenu();
      }
      return;
    }
    if (key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % options.length);
    } else if (key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + options.length) % options.length);
    } else if (key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
    } else if (key === 'End') {
      event.preventDefault();
      setActiveIndex(options.length - 1);
    } else if (key === 'Enter' || key === ' ') {
      event.preventDefault();
      const option = options[activeIndex];
      if (option) selectOption(option);
    } else if (key === 'Escape') {
      event.preventDefault();
      closeMenu(true);
    } else if (key === 'Tab') {
      closeMenu(false);
    }
  };

  const menu =
    mounted && menuPosition
      ? createPortal(
          <div
            ref={menuRef}
            id={listId}
            role="listbox"
            aria-label={ariaLabel}
            data-state={visible ? 'open' : 'closed'}
            data-align={align}
            data-placement={menuPosition.placement}
            className="me2-schedule-page me2-sched-menu"
            style={{
              top: menuPosition.top,
              bottom: menuPosition.bottom,
              left: menuPosition.left,
              right: menuPosition.right,
              minWidth: menuPosition.minWidth,
            }}
          >
            {options.map((option, index) => {
              const isSelected = option.value === value;
              const isActive = index === activeIndex;
              return (
                <button
                  key={option.value}
                  id={`${listId}-opt-${index}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-active={isActive ? 'true' : undefined}
                  onPointerEnter={() => setActiveIndex(index)}
                  onClick={() => selectOption(option)}
                  className="me2-sched-menu-item"
                >
                  <span className="truncate">{option.label}</span>
                  <Check
                    className={`h-3 w-3 shrink-0 ${
                      isSelected ? 'opacity-100' : 'opacity-0'
                    }`}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>,
          document.body
        )
      : null;

  return (
    <div ref={rootRef} className="relative inline-flex shrink-0">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => (visible ? closeMenu(true) : openMenu())}
        onKeyDown={handleTriggerKeyDown}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={visible}
        aria-controls={visible ? listId : undefined}
        aria-activedescendant={
          visible ? `${listId}-opt-${activeIndex}` : undefined
        }
        title={title}
        className={`me2-sched-trigger ${className}`}
      >
        <span className="block truncate">
          {selectedOption?.label ?? value}
        </span>
        <ChevronDown
          className="me2-sched-trigger__chevron pointer-events-none absolute top-1/2 right-2 h-3 w-3 -translate-y-1/2"
          aria-hidden="true"
        />
      </button>
      {menu}
    </div>
  );
}
