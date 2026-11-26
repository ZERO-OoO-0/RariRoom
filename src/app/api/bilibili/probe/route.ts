import { NextResponse } from 'next/server';

import { parseSourceInput, probeSource } from '@/lib/bilibili';
import { getCurrentUser } from '@/lib/session';
import { rateLimit, tooManyRequests } from '@/lib/rate-limit';
import { errorMessage, jsonError, readJson } from '@/lib/http';

export async function POST(request: Request): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return jsonError('请先登录', 401);
  const limited = rateLimit(`probe:${user.id}`, 20, 60_000);
  if (!limited.ok) return tooManyRequests(limited.retryAfter);

  let body: { input?: string };
  try {
    body = await readJson<{ input?: string }>(request);
  } catch {
    return jsonError('请求内容格式错误');
  }
  try {
    const input = parseSourceInput(String(body.input ?? ''));
    const meta = await probeSource(input);
    return NextResponse.json(meta);
  } catch (error) {
    return jsonError(errorMessage(error));
  }
}
