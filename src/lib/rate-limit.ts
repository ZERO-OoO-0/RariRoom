/**
 * 进程内固定窗口限频。
 *
 * 单进程部署足够；重启会清空，多实例不共享。
 */

export interface RateLimitResult {
  ok: boolean;
  retryAfter: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();
let lastSweep = 0;

function sweep(now: number): void {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): RateLimitResult {
  sweep(now);
  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfter: 0 };
  }
  existing.count += 1;
  if (existing.count > limit) {
    return { ok: false, retryAfter: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)) };
  }
  return { ok: true, retryAfter: 0 };
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() || 'unknown';
  return request.headers.get('x-real-ip') ?? 'local';
}

export function tooManyRequests(retryAfter: number): Response {
  return Response.json(
    { error: `操作太频繁，请 ${retryAfter} 秒后再试` },
    { status: 429, headers: { 'retry-after': String(retryAfter) } },
  );
}

export function resetRateLimits(): void {
  buckets.clear();
  lastSweep = 0;
}
