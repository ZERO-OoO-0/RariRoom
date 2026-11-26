import { NextResponse, type NextRequest } from 'next/server';

import { absoluteUrl } from '@/lib/config';
import { exchangeCode, fetchProfile } from '@/lib/oauth';
import { parseStateCookie, STATE_COOKIE } from '@/lib/oauth-state';
import { SESSION_COOKIE, sessionCookieOptions, sessionToken } from '@/lib/session';
import { upsertUser } from '@/lib/users';

function loginError(code: string): NextResponse {
  const response = NextResponse.redirect(absoluteUrl(`/login?error=${encodeURIComponent(code)}`));
  response.cookies.delete(STATE_COOKIE);
  return response;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const params = request.nextUrl.searchParams;
  const providerError = params.get('error');
  if (providerError) return loginError(providerError);

  const code = params.get('code');
  const state = params.get('state');
  const stored = parseStateCookie(request.cookies.get(STATE_COOKIE)?.value);
  if (!code || !state || !stored || stored.state !== state) return loginError('state_mismatch');

  try {
    const accessToken = await exchangeCode(code);
    const profile = await fetchProfile(accessToken);
    const user = await upsertUser({
      id: profile.sub,
      username: profile.username,
      avatarUrl: profile.avatarUrl,
    });
    const response = NextResponse.redirect(absoluteUrl(stored.next));
    response.cookies.set(SESSION_COOKIE, sessionToken(user), sessionCookieOptions());
    response.cookies.delete(STATE_COOKIE);
    return response;
  } catch (error) {
    console.error('[auth] OAuth 回调失败', error);
    return loginError(error instanceof Error ? error.message.slice(0, 80) : 'oauth_failed');
  }
}
