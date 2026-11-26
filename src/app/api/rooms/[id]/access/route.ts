import { NextResponse } from 'next/server';

import { getCurrentUser } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { accessFor } from '@/lib/rooms';
import { jsonError } from '@/lib/http';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return jsonError('请先登录', 401);
  const { id } = await context.params;
  const room = await prisma.room.findUnique({ where: { id } });
  if (!room) return jsonError('放映厅不存在', 404);

  const status = await accessFor(room, user);
  const pendingRequests =
    status === 'host'
      ? await prisma.joinRequest.count({ where: { roomId: id, status: 'pending' } })
      : 0;
  return NextResponse.json({
    status,
    pendingRequests,
    roomStatus: room.status,
    needsApproval: room.needsApproval,
  });
}
