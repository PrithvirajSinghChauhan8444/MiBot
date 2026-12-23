import { useEffect, useState } from 'react';

/**
 * Re-renders the caller on an interval so relative labels ("Today",
 * "Synced 4m ago", the now-line) never go stale while the page stays open.
 */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);

  return now;
}
