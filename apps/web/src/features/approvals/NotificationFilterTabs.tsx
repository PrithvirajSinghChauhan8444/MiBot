import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { springOrInstant, SPRING_LAYOUT } from '../../lib/motion';
import type { FeedFilter } from './notificationsViewTypes';

interface NotificationFilterTabsProps {
  value: FeedFilter;
  counts: Record<FeedFilter, number>;
  onChange: (value: FeedFilter) => void;
}

const FEED_FILTERS: { id: FeedFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'inbox', label: 'Inbox' },
];

export const NotificationFilterTabs: React.FC<NotificationFilterTabsProps> = ({
  value,
  counts,
  onChange,
}) => {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div
      className="me2-notif-tabs"
      role="tablist"
      aria-label="Filter notifications"
    >
      {FEED_FILTERS.map((tab) => {
        const active = value === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className="me2-notif-tab"
          >
            {active && (
              <motion.span
                layoutId="me2-notif-tab-pill"
                className="me2-notif-tab-pill"
                transition={springOrInstant(prefersReducedMotion, SPRING_LAYOUT)}
              />
            )}
            <span className="me2-notif-tab__content">
              {tab.label}
              <span className="me2-notif-tab__count">{counts[tab.id]}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
};
