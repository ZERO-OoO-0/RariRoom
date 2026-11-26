import { cache } from 'react';

import { prisma } from './prisma.ts';
import { secureCookies } from './config.ts';
import { signToken, verifyToken, type SessionPayload } from './tokens.ts';
import type { User } from '@prisma/client';

export const SESSION_COOKIE = 'rariroom_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function sessionToken(user: Pick<User, 'id' | 'sessionVersion'>): string {
  return signToken({ uid: user.id, ver: user.sessionVersion, exp: Date.now() + SESSION_TTL_MS });
}

export function sessionCookieOptions(): {
  httpOnly: true;
  sameSite: 'lax';
  secure: boolean;
  path: string;
  maxAge: number;
} {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: secureCookies(),
    path: '/',
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  };
}

export async function setSessionCookie(user: Pick<User, 'id' | 'sessionVersion'>): Promise<void> {
  const { cookies } = await import('next/headers');
  const jar = await cookies();
  jar.set(SESSION_COOKIE, sessionToken(user), sessionCookieOptions());
}

export async function clearSessionCookie(): Promise<void> {
  const { cookies } = await import('next/headers');
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

/** 当前登录用户；未登录返回 null。同一个请求内多次调用只查一次库。 */
export const getCurrentUser = cache(async (): Promise<User | null> => {
  const { cookies } = await import('next/headers');
  const jar = await cookies();
  const raw = jar.get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  const payload = verifyToken<SessionPayload>(raw);
  if (!payload) return null;
  const user = await prisma.user.findUnique({ where: { id: payload.uid } });
  if (!user || user.banned) return null;
  if (user.sessionVersion !== payload.ver) return null;
  return user;
});

export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) throw new Error('UNAUTHORIZED');
  return user;
}
