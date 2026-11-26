/**
 * 前后端共用的放映厅协议与座位布局。
 *
 * 这个文件不能引入 Node 或数据库相关模块，客户端组件会直接 import 类型和纯函数。
 */

export const DEFAULT_SEAT_ROWS = 6;
export const DEFAULT_SEAT_COLS = 8;
export const MIN_SEAT_ROWS = 2;
export const MIN_SEAT_COLS = 2;
export const MAX_SEAT_ROWS = 10;
export const MAX_SEAT_COLS = 12;
export const DEFAULT_SEAT_COUNT = DEFAULT_SEAT_ROWS * DEFAULT_SEAT_COLS;
export const MAX_MESSAGE_LENGTH = 200;
export const BUBBLE_MAX_CHARS = 40;
export const CHAT_RATE_LIMIT = { count: 3, windowMs: 5000 } as const;

export type RoomStatus = 'scheduled' | 'live' | 'ended' | 'cancelled';
/** video = B 站点播，live = B 站直播，screen = 影院模式（放映者共享屏幕）。 */
export type SourceKind = 'video' | 'live' | 'screen';
export type JoinStatus = 'none' | 'pending' | 'approved' | 'rejected' | 'host' | 'open';

export interface PlaybackState {
  /** 每次房主控制 +1，客户端据此判断要不要重新加载播放器 */
  version: number;
  /** 时间轴起点（秒）。直播固定为 0 */
  baseSec: number;
  /** 时间轴起点的服务器时间（Unix 毫秒），播放中时用于推算当前位置 */
  atMs: number;
  playing: boolean;
}

/** 影院模式的舞台状态。媒体流走 LiveKit，这里只同步「有没有在共享」。 */
export interface StageState {
  /** 放映者已经按下共享，并且推流成功 */
  sharing: boolean;
  /** 本次共享开始时间（Unix 毫秒） */
  startedAt: number | null;
  /** 放映者心跳中断，画面可能已经断了 */
  hostLost: boolean;
  /** 放映者是否把标签页声音一起共享了 */
  audio: boolean;
  /** 最近一次心跳的服务器时间 */
  lastHeartbeatAt: number | null;
}

export const EMPTY_STAGE: StageState = {
  sharing: false,
  startedAt: null,
  hostLost: false,
  audio: false,
  lastHeartbeatAt: null,
};

/** 舞台现在是否有可看的画面。 */
export function isStageLive(stage: StageState | null | undefined): boolean {
  return Boolean(stage && stage.sharing && !stage.hostLost);
}

export interface SeatOccupant {
  seatId: number;
  userId: string;
  username: string;
  avatarUrl: string | null;
  isHost: boolean;
  /** 入座时间（Unix 毫秒） */
  since: number;
}

export interface ChatMessage {
  id: string;
  userId: string;
  username: string;
  avatarUrl: string | null;
  text: string;
  createdAt: number;
}

export interface MemberInfo {
  userId: string;
  username: string;
  avatarUrl: string | null;
  isHost: boolean;
  muted: boolean;
  online: boolean;
}

export interface RoomView {
  id: string;
  title: string;
  note: string;
  hostId: string;
  hostName: string;
  hostAvatarUrl: string | null;
  sourceKind: SourceKind;
  sourceId: string;
  sourcePage: number;
  sourceTitle: string;
  sourceCover: string;
  sourceOwner: string;
  sourceDuration: number;
  startAt: number;
  endAt: number;
  status: RoomStatus;
  needsApproval: boolean;
  capacity: number;
  seatRows: number;
  seatCols: number;
  startedAt: number | null;
  endedAt: number | null;
  createdAt: number;
}

export interface PendingRequest {
  userId: string;
  username: string;
  avatarUrl: string | null;
  createdAt: number;
}

export interface RoomSnapshot {
  room: RoomView;
  seats: SeatOccupant[];
  playback: PlaybackState;
  stage: StageState;
  messages: ChatMessage[];
  members: MemberInfo[];
  online: number;
  muted: boolean;
  /** 当前用户是否能发言（已入场且未被禁言） */
  canChat: boolean;
  /** 仅房主可见的待审核申请 */
  pendingRequests: PendingRequest[];
}

export type ClientMessage =
  | { type: 'auth'; ticket: string }
  | { type: 'room.join'; roomId: string }
  | { type: 'room.leave' }
  | { type: 'seat.take'; seatId: number }
  | { type: 'seat.release' }
  | { type: 'chat.send'; text: string }
  | { type: 'pb.control'; action: 'play' | 'pause' | 'seek' | 'reload' | 'restart' | 'end' | 'quality'; value?: number }
  | { type: 'pb.align' }
  | { type: 'stage.share'; audio?: boolean }
  | { type: 'stage.stop' }
  | { type: 'stage.heartbeat' }
  | { type: 'mod.delete'; messageId: string }
  | { type: 'mod.mute'; userId: string; muted: boolean }
  | { type: 'ping'; t: number };

export type ServerMessage =
  | { type: 'auth.ok'; userId: string; username: string; serverTime: number }
  | { type: 'room.snapshot'; snapshot: RoomSnapshot }
  | { type: 'seat.update'; seats: SeatOccupant[] }
  | { type: 'pb.state'; playback: PlaybackState; action: string; by: string; value?: number }
  | { type: 'stage.state'; stage: StageState; action: 'share' | 'stop' | 'host_lost' | 'reset' | 'sync'; by: string }
  | { type: 'chat.message'; message: ChatMessage }
  | { type: 'chat.deleted'; messageId: string; by: string }
  | { type: 'room.members'; members: MemberInfo[]; online: number }
  | { type: 'room.status'; status: RoomStatus; room: RoomView }
  | { type: 'room.updated'; room: RoomView }
  | { type: 'room.requests'; requests: PendingRequest[] }
  | { type: 'room.access'; roomId: string; status: JoinStatus }
  | { type: 'room.notice'; text: string; level: 'info' | 'warn' }
  | { type: 'you.muted'; muted: boolean }
  | { type: 'pong'; t: number; serverTime: number }
  | { type: 'error'; code: string; message: string };

export class ProtocolError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'ProtocolError';
    this.code = code;
  }
}

export function isSeatId(value: unknown, seatCount = DEFAULT_SEAT_COUNT): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < seatCount;
}

/** 座位编号：第 1 排 A，从左到右从 1 开始。 */
export function seatLabel(seatId: number, cols = DEFAULT_SEAT_COLS): string {
  const row = Math.floor(seatId / cols);
  const col = seatId % cols;
  return `${String.fromCharCode(65 + row)}${col + 1}`;
}

/** 当前播放位置（秒）。暂停时就是 baseSec。 */
export function positionAt(playback: PlaybackState, nowMs: number): number {
  if (!playback.playing) return playback.baseSec;
  return playback.baseSec + Math.max(0, nowMs - playback.atMs) / 1000;
}

/** 客户端把本地时间换算成服务器时间：local = server - offset（offset 来自 ping 取样）。 */
export function serverNow(clockOffsetMs: number): number {
  return Date.now() + clockOffsetMs;
}

/** 气泡里显示的文本：空白压成一个空格，超过 40 个字符截断。 */
export function bubbleText(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > BUBBLE_MAX_CHARS ? `${clean.slice(0, BUBBLE_MAX_CHARS - 1)}…` : clean;
}

/** 播放器 URL。t 只接受整数秒；直播不需要时间参数。 */
export function playerUrl(room: Pick<RoomView, 'sourceKind' | 'sourceId' | 'sourcePage'>, tSec: number, autoplay: boolean, muted: boolean): string {
  if (room.sourceKind === 'screen') return '';
  if (room.sourceKind === 'live') {
    const params = new URLSearchParams({
      cid: room.sourceId,
      quality: '0',
      danmaku: '0',
      muted: muted ? '1' : '0',
    });
    return `https://www.bilibili.com/blackboard/live/live-activity-player.html?${params.toString()}`;
  }
  const params = new URLSearchParams({
    bvid: room.sourceId,
    p: String(room.sourcePage),
    t: String(Math.max(0, Math.round(tSec))),
    autoplay: autoplay ? '1' : '0',
    muted: muted ? '1' : '0',
    danmaku: '0',
  });
  return `https://player.bilibili.com/player.html?${params.toString()}`;
}

export function formatClock(sec: number): string {
  const value = Math.max(0, Math.floor(sec));
  const h = Math.floor(value / 3600);
  const m = Math.floor((value % 3600) / 60);
  const s = value % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
