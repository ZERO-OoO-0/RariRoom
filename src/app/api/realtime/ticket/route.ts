import { NextResponse } from 'next/server';

import { getCurrentUser } from '@/lib/session';
import { signToken } from '@/lib/tokens';
import { clientIp, rateLimit, tooManyRequests } from '@/lib/rate-limit';
import { jsonError } from '@/lib/http';

const TICKET_TTL_MS = 60 * 1000;

export async function POST(request: Request): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return jsonError('请先登录', 401);
  const limited = rateLimit(`ticket:${user.id}:${clientIp(request)}`, 30, 60_000);
  if (!limited.ok) return tooManyRequests(limited.retryAfter);
  const ticket = signToken({ uid: user.id, kind: 'room', exp: Date.now() + TICKET_TTL_MS });
  return NextResponse.json({ ticket, serverTime: Date.now() });
}
