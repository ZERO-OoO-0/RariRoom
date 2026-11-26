import { NextResponse } from 'next/server';

import { getCurrentUser } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { getHub } from '@/server/instance';
import { errorMessage, jsonError, readJson } from '@/lib/http';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return jsonError('请先登录', 401);
  const { id } = await context.params;

  const room = await prisma.room.findUnique({ where: { id } });
  if (!room) return jsonError('放映厅不存在', 404);
  if (room.hostId !== user.id) return jsonError('只有房主可以操作', 403);

  let body: { action?: string };
  try {
    body = await readJson<{ action?: string }>(request);
  } catch {
    return jsonError('请求内容格式错误');
  }
  const hub = getHub();
  try {
    if (body.action === 'start') {
      if (room.status !== 'scheduled') return jsonError('这场放映已经开始过了', 409);
      const view = await hub.startRoomById(id);
      return NextResponse.json({ ok: true, room: view });
    }
    if (body.action === 'end') {
      const view = await hub.endRoomById(id);
      return NextResponse.json({ ok: true, room: view });
    }
    if (body.action === 'cancel') {
      const view = await hub.cancelRoomById(id);
      return NextResponse.json({ ok: true, room: view });
    }
  } catch (error) {
    const message = errorMessage(error);
    return jsonError(message, message.includes('影院模式') ? 409 : 400);
  }
  return jsonError('不认识的操作');
}
