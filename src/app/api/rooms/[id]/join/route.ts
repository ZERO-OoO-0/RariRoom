import { NextResponse } from 'next/server';

import { getCurrentUser } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { accessFor } from '@/lib/rooms';
import { getHub } from '@/server/instance';
import { rateLimit, tooManyRequests } from '@/lib/rate-limit';
import { jsonError } from '@/lib/http';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return jsonError('请先登录', 401);
  const { id } = await context.params;
  const limited = rateLimit(`join:${user.id}:${id}`, 10, 60_000);
  if (!limited.ok) return tooManyRequests(limited.retryAfter);

  const room = await prisma.room.findUnique({ where: { id } });
  if (!room) return jsonError('放映厅不存在', 404);
  if (room.status === 'ended' || room.status === 'cancelled') {
    return jsonError('这场放映已经结束了', 409);
  }

  const access = await accessFor(room, user);
  if (access === 'host' || access === 'open' || access === 'approved') {
    return NextResponse.json({ status: access });
  }

  const approved = await prisma.joinRequest.count({ where: { roomId: id, status: 'approved' } });
  if (approved + 1 > room.capacity) return jsonError('放映厅已经满员了', 409);

  await prisma.joinRequest.upsert({
    where: { roomId_userId: { roomId: id, userId: user.id } },
    create: { roomId: id, userId: user.id, status: 'pending' },
    update: { status: 'pending', decidedAt: null, createdAt: new Date() },
  });
  await getHub().notifyRequests(id);
  return NextResponse.json({ status: 'pending' });
}
