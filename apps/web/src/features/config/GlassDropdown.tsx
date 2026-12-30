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
import './glassDropdown.css';

export interface GlassDropdownOption<T extends string> {
  value: T;
  label: string;
  description?: string;
  group?: string;
  icon?: React.ComponentType<{ className?: string }>;
}

interface GlassDropdownProps<T extends string> {
  value: T;
  options: readonly GlassDropdownOption<T>[];
  onChange: (value: T, origin?: HTMLElement | null) => void;
  ariaLabel: string;
  className?: string;
  align?: 'start' | 'end';
  disabled?: boolean;
  placeholder?: string;
  menuWidth?: number;
}

interface MenuPosition {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  placement: 'top' | 'bottom';
}

const MENU_CLOSE_MS = 160;
const DEFAULT_MENU_WIDTH = 240;

/**
 * Glassmorphic dropdown with a portalled translucent menu, spring
 * blur/scale reveal, keyboard navigation, and outside-click dismissal.
 */
export function GlassDropdown<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  className = '',
  align = 'start',
  disabled = false,
  placeholder,
  menuWidth: preferredMenuWidth,
}: GlassDropdownProps<T>) {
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
    const estimatedHeight =
      options.reduce(
        (sum, option) => sum + (option.description ? 48 : 38),
        0
      ) +
      options.length * 2 +
      16;
    const openUp =
      rect.bottom + estimatedHeight + 10 > window.innerHeight &&
      rect.top - estimatedHeight - 10 > 0;
    const desiredWidth = preferredMenuWidth ?? DEFAULT_MENU_WIDTH;
    const width = Math.min(
      Math.max(Math.round(rect.width), desiredWidth),
      Math.max(180, window.innerWidth - 16)
    );
    const rawLeft =
      align === 'end' ? rect.right - width : rect.left;
    const left = Math.max(
      8,
      Math.min(Math.round(rawLeft), window.innerWidth - width - 8)
    );
    setMenuPosition({
      top: openUp ? undefined : Math.round(rect.bottom + 6),
      bottom: openUp ? Math.round(window.innerHeight - rect.top + 6) : undefined,
      left,
      width,
      placement: openUp ? 'top' : 'bottom',
    });
  }, [align, options, preferredMenuWidth]);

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
    (option: GlassDropdownOption<T>) => {
      onChange(option.value, triggerRef.current);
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
      if (
        rootRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      closeMenu(false);
    };
    const handleResize = () => closeMenu(false);
    const handleScroll = (event: Event) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      closeMenu(false);
    };
    document.addEventListener('pointerdown', handleOutside, true);
    window.addEventListener('resize', handleResize);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('pointerdown', handleOutside, true);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', handleScroll, true);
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
            className="me2-glass-menu"
            style={{
              top: menuPosition.top,
              bottom: menuPosition.bottom,
              left: menuPosition.left,
              width: menuPosition.width,
            }}
          >
            {options.map((option, index) => {
              const isSelected = option.value === value;
              const isActive = index === activeIndex;
              const showGroup =
                option.group &&
                (index === 0 || options[index - 1]?.group !== option.group);
              const OptionIcon = option.icon;
              return (
                <React.Fragment key={`${option.value}-${index}`}>
                  {showGroup && (
                    <div className="me2-glass-menu__group" aria-hidden="true">
                      {option.group}
                    </div>
                  )}
                  <button
                    id={`${listId}-opt-${index}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-active={isActive ? 'true' : undefined}
                    data-selected={isSelected ? 'true' : undefined}
                    onPointerEnter={() => setActiveIndex(index)}
                    onClick={() => selectOption(option)}
                    className="me2-glass-menu__item"
                  >
                    {OptionIcon && (
                      <span
                        className="me2-glass-menu__icon"
                        aria-hidden="true"
                      >
                        <OptionIcon className="h-3.5 w-3.5" />
                      </span>
                    )}
                    <span className="me2-glass-menu__copy">
                      <span className="me2-glass-menu__label">
                        {option.label}
                      </span>
                      {option.description && (
                        <span className="me2-glass-menu__desc">
                          {option.description}
                        </span>
                      )}
                    </span>
                    <Check
                      className={`me2-glass-menu__check ${
                        isSelected ? 'is-selected' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                </React.Fragment>
              );
            })}
          </div>,
          document.body
        )
      : null;

  return (
    <div
      ref={rootRef}
      className={`me2-glass-dropdown me2-glass-dropdown--field ${className}`}
    >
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
        data-value={value}
        className="me2-glass-trigger me2-glass-trigger--field"
      >
        <span className="me2-glass-trigger__label">
          {selectedOption?.label ?? placeholder ?? value}
        </span>
        <ChevronDown
          className="me2-glass-trigger__chevron"
          aria-hidden="true"
        />
      </button>
      {menu}
    </div>
  );
}
