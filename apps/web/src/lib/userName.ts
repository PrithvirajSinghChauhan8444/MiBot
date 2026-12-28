export const DEFAULT_USER_NAME = 'USER';

export function isPlaceholderUserName(name: string | null | undefined): boolean {
  const trimmed = (name ?? '').trim();
  return !trimmed || trimmed.toLowerCase() === 'user';
}

export function resolveUserDisplayName(name: string | null | undefined): string {
  const trimmed = (name ?? '').trim();
  return isPlaceholderUserName(trimmed) ? DEFAULT_USER_NAME : trimmed;
}

export function resolveUserFirstName(name: string | null | undefined): string {
  const display = resolveUserDisplayName(name);
  return display.split(/\s+/)[0] || DEFAULT_USER_NAME;
}
