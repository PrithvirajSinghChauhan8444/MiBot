import type { AuthRequirement } from '../types/chat';

const AUTO_ACCOUNT_VALUES = new Set(['', 'auto', 'default', 'any', 'none']);

export function isAutoGoogleAccount(account?: string): boolean {
  return AUTO_ACCOUNT_VALUES.has((account ?? '').trim().toLowerCase());
}

export function formatAuthAccountLabel(auth: Pick<AuthRequirement, 'account' | 'resolvedEmail'>): string {
  const resolved = (auth.resolvedEmail ?? '').trim();
  if (resolved) return resolved;
  const account = (auth.account ?? '').trim();
  if (account && !isAutoGoogleAccount(account)) {
    return account.includes('@') ? account : `${account} account`;
  }
  return 'choose an account';
}

export function buildChooseAnotherAccountUrl(authUrl?: string): string | undefined {
  if (!authUrl) return undefined;
  try {
    const url = new URL(authUrl);
    url.searchParams.set('prompt', 'select_account consent');
    url.searchParams.delete('login_hint');
    return url.toString();
  } catch {
    return authUrl;
  }
}
