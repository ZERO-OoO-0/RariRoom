import { NextResponse } from 'next/server';

import { getCurrentUser } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { getRoomWithHost, roomView } from '@/lib/rooms';
import { getHub } from '@/server/instance';
import { jsonError, readJson } from '@/lib/http';
import { MAX_SEAT_COLS, MAX_SEAT_ROWS, MIN_SEAT_COLS, MIN_SEAT_ROWS } from '@/shared/protocol';

interface UpdateBody {
  title?: string;
  note?: string;
  needsApproval?: boolean;
  capacity?: number;
  seatRows?: number;
  seatCols?: number;
  startAt?: string;
  endAt?: string;
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return jsonError('请先登录', 401);
  const { id } = await context.params;

  const room = await prisma.room.findUnique({ where: { id } });
  if (!room) return jsonError('放映厅不存在', 404);
  if (room.hostId !== user.id) return jsonError('只有房主可以修改', 403);

  let body: UpdateBody;
  try {
    body = await readJson<UpdateBody>(request);
  } catch {
    return jsonError('请求内容格式错误');
  }

  const data: {
    title?: string;
    note?: string;
    needsApproval?: boolean;
    capacity?: number;
    seatRows?: number;
    seatCols?: number;
    startAt?: Date;
    endAt?: Date;
  } = {};

  let nextRows = room.seatRows;
  let nextCols = room.seatCols;
  let layoutChanged = false;

  if (body.seatRows !== undefined || body.seatCols !== undefined) {
    if (room.status !== 'scheduled') return jsonError('放映开始后不能再改座位布局');
    const rows = Number(body.seatRows ?? room.seatRows);
    const cols = Number(body.seatCols ?? room.seatCols);
    if (!Number.isInteger(rows) || rows < MIN_SEAT_ROWS || rows > MAX_SEAT_ROWS) {
      return jsonError(`座位排数需为 ${MIN_SEAT_ROWS} 到 ${MAX_SEAT_ROWS} 之间的整数`);
    }
    if (!Number.isInteger(cols) || cols < MIN_SEAT_COLS || cols > MAX_SEAT_COLS) {
      return jsonError(`座位列数需为 ${MIN_SEAT_COLS} 到 ${MAX_SEAT_COLS} 之间的整数`);
    }
    layoutChanged = rows !== room.seatRows || cols !== room.seatCols;
    nextRows = rows;
    nextCols = cols;
    data.seatRows = rows;
    data.seatCols = cols;
  }

  const seatTotal = nextRows * nextCols;

  if (typeof body.title === 'string') {
    const title = body.title.trim();
    if (!title) return jsonError('片名不能为空');
    if (title.length > 60) return jsonError('片名最多 60 个字符');
    data.title = title;
  }
  if (typeof body.note === 'string') data.note = body.note.trim().slice(0, 200);
  if (typeof body.needsApproval === 'boolean') data.needsApproval = body.needsApproval;
  if (typeof body.capacity === 'number') {
    data.capacity = Math.min(seatTotal, Math.max(1, Math.round(body.capacity)));
  } else if (layoutChanged && room.capacity > seatTotal) {
    data.capacity = seatTotal;
  }

  if (body.startAt !== undefined || body.endAt !== undefined) {
    if (room.status !== 'scheduled') return jsonError('放映已经开始，不能再改时间');
    const startAt = new Date(String(body.startAt ?? room.startAt.toISOString()));
    const endAt = new Date(String(body.endAt ?? room.endAt.toISOString()));
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
      return jsonError('开始或结束时间不正确');
    }
    if (endAt.getTime() <= startAt.getTime()) return jsonError('结束时间必须晚于开始时间');
    if (endAt.getTime() - startAt.getTime() > 12 * 60 * 60 * 1000) return jsonError('一场放映最长十二小时');
    data.startAt = startAt;
    data.endAt = endAt;
  }

  await prisma.room.update({ where: { id }, data });
  await getHub().refreshRoom(id, { resetSeats: layoutChanged });
  const updated = await getRoomWithHost(id);
  if (!updated) return jsonError('放映厅不存在', 404);
  return NextResponse.json({ ok: true, room: roomView(updated) });
}
