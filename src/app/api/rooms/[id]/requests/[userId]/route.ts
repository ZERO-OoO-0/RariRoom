import { NextResponse } from 'next/server';

import { getCurrentUser } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { getHub } from '@/server/instance';
import { jsonError, readJson } from '@/lib/http';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; userId: string }> },
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return jsonError('请先登录', 401);
  const { id, userId } = await context.params;

  const room = await prisma.room.findUnique({ where: { id } });
  if (!room) return jsonError('放映厅不存在', 404);
  if (room.hostId !== user.id) return jsonError('只有房主可以审核申请', 403);

  let body: { decision?: string };
  try {
    body = await readJson<{ decision?: string }>(request);
  } catch {
    return jsonError('请求内容格式错误');
  }
  const decision = body.decision === 'approve' ? 'approved' : body.decision === 'reject' ? 'rejected' : '';
  if (!decision) return jsonError('审核结果不正确');

  const requestRow = await prisma.joinRequest.findUnique({
    where: { roomId_userId: { roomId: id, userId } },
  });
  if (!requestRow) return jsonError('找不到这条申请', 404);

  if (decision === 'approved') {
    const approved = await prisma.joinRequest.count({ where: { roomId: id, status: 'approved' } });
    if (approved + 1 > room.capacity) return jsonError('放映厅已经满员了', 409);
  }

  await prisma.joinRequest.update({
    where: { roomId_userId: { roomId: id, userId } },
    data: { status: decision, decidedAt: new Date() },
  });

  const hub = getHub();
  hub.notifyAccess(id, userId, decision === 'approved' ? 'approved' : 'rejected');
  await hub.notifyRequests(id);
  return NextResponse.json({ ok: true, status: decision });
}
