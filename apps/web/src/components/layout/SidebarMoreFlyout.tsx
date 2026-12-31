import React from 'react';
import type { NavRoute } from '../../types/navigation';
import type { NavItemConfig } from './sidebarConfig';

interface SidebarMoreFlyoutProps {
  menuId: string;
  panelRef: React.RefObject<HTMLDivElement | null>;
  placement: 'above' | 'right';
  state?: 'open' | 'closing';
  embedded?: boolean;
  items: NavItemConfig[];
  activeRoute: NavRoute;
  showActiveRoute: boolean;
  onSelectRoute: (
    route: NavRoute,
    triggerElement?: HTMLElement | null
  ) => void;
}

export function handleFlyoutArrowKeys(
  event: React.KeyboardEvent<HTMLDivElement>
): void {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  const menuButtons = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>('button, a')
  );
  if (menuButtons.length === 0) return;
  event.preventDefault();

  const currentIndex = menuButtons.indexOf(
    document.activeElement as HTMLButtonElement
  );
  let nextIndex = 0;
  if (event.key === 'End') {
    nextIndex = menuButtons.length - 1;
  } else if (event.key === 'ArrowDown') {
    nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % menuButtons.length;
  } else if (event.key === 'ArrowUp') {
    nextIndex =
      currentIndex <= 0 ? menuButtons.length - 1 : currentIndex - 1;
  }
  menuButtons[nextIndex]?.focus();
}

export const SidebarMoreFlyout: React.FC<SidebarMoreFlyoutProps> = ({
  menuId,
  panelRef,
  placement,
  state = 'open',
  embedded = false,
  items,
  activeRoute,
  showActiveRoute,
  onSelectRoute,
}) => (
  <div
    ref={panelRef}
    className={
      embedded
        ? 'me2-sidebar__more-panel me2-sidebar__more-panel--embedded'
        : 'me2-sidebar__more-panel'
    }
    data-placement={embedded ? undefined : placement}
    data-state={embedded ? undefined : state}
    onKeyDown={handleFlyoutArrowKeys}
  >
    <div className="me2-sidebar__more-heading">Workspace tools</div>
    <nav
      id={menuId}
      aria-label="Workspace tools"
      className="me2-sidebar__more-list"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active = showActiveRoute && activeRoute === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={(event) => onSelectRoute(item.id, event.currentTarget)}
            aria-current={active ? 'page' : undefined}
            className="me2-sidebar__more-item"
          >
            <Icon
              className="me2-sidebar__more-item-icon"
              strokeWidth={active ? 2.1 : 1.8}
              aria-hidden="true"
            />
            <span className="me2-sidebar__more-item-label">{item.label}</span>
            {item.badge !== undefined && (
              <span className="me2-sidebar__more-badge">{item.badge}</span>
            )}
          </button>
        );
      })}
    </nav>
  </div>
);
