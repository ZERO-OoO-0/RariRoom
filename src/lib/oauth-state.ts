/** OAuth state cookie 的名字与回调地址的校验。 */

export const STATE_COOKIE = 'rariroom_oauth_state';

export function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return '/';
  return raw.slice(0, 300);
}

export function parseStateCookie(raw: string | undefined): { state: string; next: string } | null {
  if (!raw) return null;
  const index = raw.indexOf('|');
  if (index <= 0) return null;
  return { state: raw.slice(0, index), next: safeNext(raw.slice(index + 1)) };
}
