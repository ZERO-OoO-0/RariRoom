import { NextResponse } from 'next/server';

import { getCurrentUser } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { parseSourceInput, probeSource } from '@/lib/bilibili';
import { newRoomId } from '@/lib/rooms';
import { rateLimit, tooManyRequests } from '@/lib/rate-limit';
import { errorMessage, jsonError, readJson } from '@/lib/http';
import {
  DEFAULT_SEAT_COLS,
  DEFAULT_SEAT_ROWS,
  MAX_SEAT_COLS,
  MAX_SEAT_ROWS,
  MIN_SEAT_COLS,
  MIN_SEAT_ROWS,
  type SourceKind,
} from '@/shared/protocol';

const MAX_TITLE = 60;
const MAX_NOTE = 200;
const MAX_AHEAD_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_DURATION_MS = 12 * 60 * 60 * 1000;

interface CreateBody {
  title?: string;
  note?: string;
  mode?: 'bilibili' | 'cinema';
  source?: string;
  startAt?: string;
  endAt?: string;
  needsApproval?: boolean;
  capacity?: number;
  seatRows?: number;
  seatCols?: number;
}

function seatCount(raw: unknown, fallback: number, min: number, max: number, label: string): number {
  const value = Number(raw ?? fallback);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${label}需为 ${min} 到 ${max} 之间的整数`);
  }
  return value;
}

export async function POST(request: Request): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return jsonError('请先登录', 401);
  const limited = rateLimit(`room-create:${user.id}`, 6, 60_000);
  if (!limited.ok) return tooManyRequests(limited.retryAfter);

  let body: CreateBody;
  try {
    body = await readJson<CreateBody>(request);
  } catch {
    return jsonError('请求内容格式错误');
  }

  const title = String(body.title ?? '').trim();
  if (!title) return jsonError('给这场放映起个名字');
  if (title.length > MAX_TITLE) return jsonError(`片名最多 ${MAX_TITLE} 个字符`);
  const note = String(body.note ?? '').trim().slice(0, MAX_NOTE);
  let seatRows: number;
  let seatCols: number;
  try {
    seatRows = seatCount(body.seatRows, DEFAULT_SEAT_ROWS, MIN_SEAT_ROWS, MAX_SEAT_ROWS, '座位排数');
    seatCols = seatCount(body.seatCols, DEFAULT_SEAT_COLS, MIN_SEAT_COLS, MAX_SEAT_COLS, '座位列数');
  } catch (error) {
    return jsonError(errorMessage(error));
  }
  const seatTotal = seatRows * seatCols;
  const requestedCapacity = Number(body.capacity ?? seatTotal);
  const capacity = Math.min(
    seatTotal,
    Math.max(1, Number.isFinite(requestedCapacity) ? Math.round(requestedCapacity) : seatTotal),
  );
  const needsApproval = Boolean(body.needsApproval);
  const cinema = body.mode === 'cinema';

  let sourceKind: SourceKind;
  let sourceId = '';
  let sourcePage = 1;
  let sourceTitle = '';
  let sourceCover = '';
  let sourceOwner = '';
  let sourceDuration = 0;
  if (cinema) {
    sourceKind = 'screen';
    sourceTitle = '影院模式 · 屏幕共享';
  } else {
    let meta;
    try {
      const sourceInput = parseSourceInput(String(body.source ?? ''));
      meta = await probeSource(sourceInput);
    } catch (error) {
      return jsonError(errorMessage(error));
    }
    sourceKind = meta.kind;
    sourceId = meta.id;
    sourcePage = meta.page;
    sourceTitle = meta.title;
    sourceCover = meta.cover;
    sourceOwner = meta.owner;
    sourceDuration = meta.durationSec ?? 0;
  }

  const startAt = new Date(String(body.startAt ?? ''));
  const endAt = new Date(String(body.endAt ?? ''));
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
    return jsonError('开始或结束时间不正确');
  }
  const now = Date.now();
  if (startAt.getTime() < now - 10 * 60 * 1000) return jsonError('开始时间不能早于十分钟前');
  if (startAt.getTime() > now + MAX_AHEAD_MS) return jsonError('开始时间太远了');
  if (endAt.getTime() <= startAt.getTime()) return jsonError('结束时间必须晚于开始时间');
  if (endAt.getTime() - startAt.getTime() > MAX_DURATION_MS) return jsonError('一场放映最长十二小时');

  // B 站片源可以同时开很多场；影院模式在开始放映时由 Hub 检查全局唯一。
  let id = newRoomId();
  while (await prisma.room.findUnique({ where: { id } })) id = newRoomId();

  await prisma.room.create({
    data: {
      id,
      title,
      note,
      hostId: user.id,
      sourceKind,
      sourceId,
      sourcePage,
      sourceTitle,
      sourceCover,
      sourceOwner,
      sourceDuration,
      startAt,
      endAt,
      needsApproval,
      capacity,
      seatRows,
      seatCols,
      status: 'scheduled',
    },
  });

  return NextResponse.json({ id });
}
