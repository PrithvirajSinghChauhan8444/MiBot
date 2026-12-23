const DAEMON_SESSION_IDS = new Set(['gmail_watcher']);
const DAEMON_SESSION_PREFIXES = ['gmail_', 'scheduler_'];

/**
 * Background daemons own dedicated sessions (for example the Gmail watcher's
 * shared proactive session and scheduler run sessions). Those belong in the
 * Daemons workspace, not in the user's main chat history.
 */
export function isDaemonOwnedSession(
  sessionId: string,
  channel?: string
): boolean {
  if (channel?.trim().toUpperCase() === 'INTERNAL') return true;
  if (DAEMON_SESSION_IDS.has(sessionId)) return true;
  return DAEMON_SESSION_PREFIXES.some((prefix) => sessionId.startsWith(prefix));
}
