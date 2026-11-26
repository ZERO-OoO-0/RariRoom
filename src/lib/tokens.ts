import { createHmac, timingSafeEqual } from 'node:crypto';

import { config } from './config.ts';

export interface SessionPayload {
  uid: string;
  ver: number;
  exp: number;
}

export interface RoomTicketPayload {
  uid: string;
  kind: 'room';
  exp: number;
}

type AnyPayload = SessionPayload | RoomTicketPayload;

function sign(body: string): string {
  return createHmac('sha256', config.sessionSecret).update(body).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function signToken(payload: AnyPayload): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return `${body}.${sign(body)}`;
}

export function verifyToken<T extends AnyPayload>(token: string): T | null {
  const dot = token.indexOf('.');
  if (dot <= 0 || dot === token.length - 1) return null;
  const body = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  if (!safeEqual(signature, sign(body))) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
    if (typeof payload.exp !== 'number' || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}
