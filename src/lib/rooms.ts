import { randomBytes } from 'node:crypto';

import { prisma } from './prisma.ts';
import type { PlaybackState, RoomStatus, RoomView, SourceKind, JoinStatus } from '../shared/protocol.ts';
import type { JoinRequest, Prisma, Room, User } from '@prisma/client';

const ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export function newRoomId(): string {
  const bytes = randomBytes(8);
  let id = '';
  for (const byte of bytes) id += ID_ALPHABET[byte % ID_ALPHABET.length];
  return id;
}

export function emptyPlayback(now = Date.now()): PlaybackState {
  return { version: 1, baseSec: 0, atMs: now, playing: false };
}

export function parsePlayback(raw: string, now = Date.now()): PlaybackState {
  if (!raw) return emptyPlayback(now);
  try {
    const parsed = JSON.parse(raw) as Partial<PlaybackState>;
    if (
      typeof parsed.version === 'number' &&
      typeof parsed.baseSec === 'number' &&
      typeof parsed.atMs === 'number' &&
      typeof parsed.playing === 'boolean'
    ) {
      return {
        version: parsed.version,
        baseSec: parsed.baseSec,
        atMs: parsed.atMs,
        playing: parsed.playing,
      };
    }
  } catch {
    // 数据损坏时回到起点，避免整个页面无法打开
  }
  return emptyPlayback(now);
}

export function serializePlayback(playback: PlaybackState): string {
  return JSON.stringify(playback);
}

type RoomWithHost = Room & { host: User };

export function roomView(room: RoomWithHost): RoomView {
  return {
    id: room.id,
    title: room.title,
    note: room.note,
    hostId: room.hostId,
    hostName: room.host.username,
    hostAvatarUrl: room.host.avatarUrl,
    sourceKind: room.sourceKind as SourceKind,
    sourceId: room.sourceId,
    sourcePage: room.sourcePage,
    sourceTitle: room.sourceTitle,
    sourceCover: room.sourceCover,
    sourceOwner: room.sourceOwner,
    sourceDuration: room.sourceDuration,
    startAt: room.startAt.getTime(),
    endAt: room.endAt.getTime(),
    status: room.status as RoomStatus,
    needsApproval: room.needsApproval,
    capacity: room.capacity,
    seatRows: room.seatRows,
    seatCols: room.seatCols,
    startedAt: room.startedAt?.getTime() ?? null,
    endedAt: room.endedAt?.getTime() ?? null,
    createdAt: room.createdAt.getTime(),
  };
}

export async function getRoomWithHost(roomId: string): Promise<RoomWithHost | null> {
  return prisma.room.findUnique({ where: { id: roomId }, include: { host: true } });
}

/** 入场资格。open 表示房间不需要审核，登录用户都可以进。 */
export async function accessFor(room: Room, user: Pick<User, 'id'> | null): Promise<JoinStatus> {
  if (!user) return 'none';
  if (room.hostId === user.id) return 'host';
  // 已经结束的放映对所有人只读开放，方便回看聊天记录
  if (room.status === 'ended') return 'open';
  if (!room.needsApproval) return 'open';
  const request = await prisma.joinRequest.findUnique({
    where: { roomId_userId: { roomId: room.id, userId: user.id } },
  });
  return (request?.status as JoinStatus | undefined) ?? 'none';
}

export function canAttend(access: JoinStatus): boolean {
  return access === 'host' || access === 'open' || access === 'approved';
}

export async function pendingRequests(roomId: string): Promise<Array<JoinRequest & { user: User }>> {
  return prisma.joinRequest.findMany({
    where: { roomId, status: 'pending' },
    include: { user: true },
    orderBy: { createdAt: 'asc' },
  });
}

export interface RoomListEntry extends RoomView {
  goingCount: number;
}

/** 列表页需要的人数：已批准的申请 + 房主。 */
/** 大厅只列正在放映与即将开始的场次；往期走 `endedRoomPage`。 */
export async function roomListEntries(): Promise<RoomListEntry[]> {
  const rooms = await prisma.room.findMany({
    where: { status: { in: ['live', 'scheduled'] } },
    include: {
      host: true,
      _count: { select: { joinRequests: { where: { status: 'approved' } } } },
    },
    orderBy: [{ startAt: 'asc' }],
  });
  return rooms.map((room) => ({
    ...roomView(room),
    goingCount: room._count.joinRequests + 1,
  }));
}

export async function endedRoomCount(): Promise<number> {
  return prisma.room.count({ where: { status: 'ended' } });
}

export interface EndedRoomQuery {
  /** 片名关键词；空串表示不过滤。 */
  q?: string;
  /** 开始时间下界（Unix 毫秒）。 */
  from?: number;
  /** 开始时间上界（Unix 毫秒）。 */
  to?: number;
  page?: number;
  pageSize?: number;
}

export interface EndedRoomPage {
  entries: RoomListEntry[];
  total: number;
  page: number;
  pages: number;
  pageSize: number;
}

/**
 * 往期放映：只查已结束的房间，按开始时间倒序，默认每页 10 场。
 * 页码超出范围时收束到最后一页，链接与页码输入框不会指到空白页。
 */
export async function endedRoomPage(query: EndedRoomQuery): Promise<EndedRoomPage> {
  const pageSize = Math.min(50, Math.max(1, Math.trunc(query.pageSize ?? 10)));
  const where: Prisma.RoomWhereInput = { status: 'ended' };
  const keyword = query.q?.trim();
  if (keyword) where.title = { contains: keyword };
  if (query.from !== undefined || query.to !== undefined) {
    where.startAt = {
      ...(query.from !== undefined ? { gte: new Date(query.from) } : {}),
      ...(query.to !== undefined ? { lte: new Date(query.to) } : {}),
    };
  }

  const total = await prisma.room.count({ where });
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Math.trunc(query.page ?? 1)), pages);
  const rooms = await prisma.room.findMany({
    where,
    include: {
      host: true,
      _count: { select: { joinRequests: { where: { status: 'approved' } } } },
    },
    orderBy: [{ startAt: 'desc' }, { createdAt: 'desc' }],
    skip: (page - 1) * pageSize,
    take: pageSize,
  });

  return {
    entries: rooms.map((room) => ({
      ...roomView(room),
      goingCount: room._count.joinRequests + 1,
    })),
    total,
    page,
    pages,
    pageSize,
  };
}

export function roomStatusOf(room: Room): RoomStatus {
  return room.status as RoomStatus;
}

/** 聊天与入座的公共校验：房间已结束 / 已取消时只读。 */
export function roomAcceptsActivity(status: RoomStatus): boolean {
  return status === 'scheduled' || status === 'live';
}

export async function markMuted(roomId: string, userId: string, muted: boolean): Promise<void> {
  if (muted) {
    await prisma.roomMute.upsert({
      where: { roomId_userId: { roomId, userId } },
      create: { roomId, userId },
      update: {},
    });
    return;
  }
  await prisma.roomMute.deleteMany({ where: { roomId, userId } });
}

export async function isMuted(roomId: string, userId: string): Promise<boolean> {
  const row = await prisma.roomMute.findUnique({
    where: { roomId_userId: { roomId, userId } },
  });
  return Boolean(row);
}

export async function touchRoom(roomId: string, data: Partial<Room>): Promise<void> {
  await prisma.room.update({ where: { id: roomId }, data });
}
