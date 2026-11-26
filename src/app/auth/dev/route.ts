import { NextResponse, type NextRequest } from 'next/server';

import { absoluteUrl, config } from '@/lib/config';
import { safeNext } from '@/lib/oauth-state';
import { clientIp, rateLimit, tooManyRequests } from '@/lib/rate-limit';
import { SESSION_COOKIE, sessionCookieOptions, sessionToken } from '@/lib/session';
import { devLogin } from '@/lib/users';

/** 开发登录：`RARIROOM_DEV_LOGIN=1` 时用任意名字直接建号。公网部署必须关掉。 */
export async function POST(request: NextRequest): Promise<Response> {
  if (!config.devLogin) {
    return NextResponse.redirect(absoluteUrl('/login?error=dev_disabled'), 303);
  }
  const limited = rateLimit(`auth-dev:${clientIp(request)}`, 100, 10 * 60 * 1000);
  if (!limited.ok) {
    return NextResponse.redirect(
      absoluteUrl(`/login?error=${encodeURIComponent(`尝试次数太多，请 ${limited.retryAfter} 秒后再试`)}`),
      303,
    );
  }
  const form = await request.formData();
  const name = String(form.get('name') ?? '').trim();
  const next = safeNext(String(form.get('next') ?? '/'));
  if (!name) return NextResponse.redirect(absoluteUrl('/login?error=name_required'), 303);

  const user = await devLogin(name);
  const response = NextResponse.redirect(absoluteUrl(next), 303);
  response.cookies.set(SESSION_COOKIE, sessionToken(user), sessionCookieOptions());
  return response;
}
