import { randomBytes } from 'node:crypto';

import { NextResponse, type NextRequest } from 'next/server';

import { absoluteUrl, oauthUsableHere, secureCookies } from '@/lib/config';
import { buildAuthorizeUrl } from '@/lib/oauth';
import { STATE_COOKIE, safeNext } from '@/lib/oauth-state';
import { clientIp, rateLimit, tooManyRequests } from '@/lib/rate-limit';

export async function GET(request: NextRequest): Promise<Response> {
  if (!oauthUsableHere()) {
    const reason = process.env.RARIROOM_OAUTH_CLIENT_ID ? 'oauth_wrong_host' : 'oauth_not_configured';
    return NextResponse.redirect(absoluteUrl(`/login?error=${reason}`));
  }
  const limited = rateLimit(`auth-start:${clientIp(request)}`, 20, 60_000);
  if (!limited.ok) {
    return NextResponse.redirect(
      absoluteUrl(`/login?error=${encodeURIComponent(`登录尝试太频繁，请 ${limited.retryAfter} 秒后再试`)}`),
    );
  }
  const state = randomBytes(16).toString('hex');
  const next = safeNext(request.nextUrl.searchParams.get('next'));
  const response = NextResponse.redirect(buildAuthorizeUrl(state));
  response.cookies.set(STATE_COOKIE, `${state}|${next}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: secureCookies(),
    path: '/',
    maxAge: 600,
  });
  return response;
}
