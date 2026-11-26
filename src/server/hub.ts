/**
 * 放映厅 WebSocket 服务。
 *
 * 一个进程里同时跑 Next.js 与这个 Hub。Hub 负责：入场票据校验、座位、聊天、
 * 播放时间轴广播、房主控制与审核通知。座位和时间轴是进程内状态；时间轴每次变化
 * 都写回 Room.playbackJson，进程重启后从最后一次控制的位置继续。
 */

import { WebSocket, WebSocketServer } from 'ws';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';

import { prisma } from '../lib/prisma.ts';
import {
  accessFor,
  canAttend,
  getRoomWithHost,
  parsePlayback,
  roomView,
  serializePlayback,
} from '../lib/rooms.ts';
import { verifyToken, type RoomTicketPayload } from '../lib/tokens.ts';
import {
  CHAT_RATE_LIMIT,
  EMPTY_STAGE,
  MAX_MESSAGE_LENGTH,
  isSeatId,
  positionAt,
  type ChatMessage,
  type ClientMessage,
  type JoinStatus,
  type MemberInfo,
  type PendingRequest,
  type PlaybackState,
  type RoomSnapshot,
  type RoomStatus,
  type RoomView,
  type SeatOccupant,
  type ServerMessage,
  type StageState,
} from '../shared/protocol.ts';
import type { Room, User } from '@prisma/client';

const AUTH_TIMEOUT_MS = 8_000;
const IDLE_TIMEOUT_MS = 45_000;
const HEARTBEAT_MS = 10_000;
const SEAT_GRACE_MS = 20_000;
const EMPTY_ROOM_CLEANUP_MS = 60_000;
const STAGE_HOST_LOST_MS = 15_000;
const MAX_CONNECTIONS = 256;
const MAX_SOCKETS_PER_USER = 6;
const MAX_FRAMES_PER_SECOND = 60;

type RoomWithHost = Room & { host: User };

interface Client {
  ws: WebSocket;
  userId: string;
  username: string;
  avatarUrl: string | null;
  roomId: string | null;
  isHost: boolean;
  lastSeen: number;
  frameWindowStart: number;
  frameCount: number;
  authTimer: NodeJS.Timeout | null;
}

interface RoomState {
  room: RoomWithHost;
  clients: Set<Client>;
  seats: Map<number, SeatOccupant>;
  seatTimers: Map<string, NodeJS.Timeout>;
  chatTimes: Map<string, number[]>;
  muted: Set<string>;
  mutedLoaded: boolean;
  cleanupTimer: NodeJS.Timeout | null;
  stage: StageState;
  stageTimer: NodeJS.Timeout | null;
}

function send(ws: WebSocket, message: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
}

function fail(ws: WebSocket, code: string, message: string): void {
  send(ws, { type: 'error', code, message });
}

export class RoomHub {
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  private readonly clients = new Set<Client>();
  private readonly userClients = new Map<string, Set<Client>>();
  private readonly rooms = new Map<string, RoomState>();
  private readonly heartbeat: NodeJS.Timeout;
  /** 影院模式的开播串行锁：同一时间只允许一场进入 live。 */
  private cinemaGate: Promise<void> = Promise.resolve();

  constructor() {
    this.wss.on('connection', (ws) => this.accept(ws));
    this.heartbeat = setInterval(() => this.sweep(), HEARTBEAT_MS);
  }

  handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void {
    this.wss.handleUpgrade(request, socket, head, (ws) => {
      this.wss.emit('connection', ws, request);
    });
  }

  close(): void {
    clearInterval(this.heartbeat);
    for (const client of this.clients) client.ws.terminate();
    for (const state of this.rooms.values()) {
      if (state.cleanupTimer) clearTimeout(state.cleanupTimer);
      if (state.stageTimer) clearTimeout(state.stageTimer);
      for (const timer of state.seatTimers.values()) clearTimeout(timer);
    }
    this.clients.clear();
    this.userClients.clear();
    this.rooms.clear();
    this.wss.close();
  }

  private accept(ws: WebSocket): void {
    if (this.clients.size >= MAX_CONNECTIONS) {
      fail(ws, 'server_full', '放映厅连接数已满，请稍后再试');
      ws.close(1013, 'server full');
      return;
    }

    const client: Client = {
      ws,
      userId: '',
      username: '',
      avatarUrl: null,
      roomId: null,
      isHost: false,
      lastSeen: Date.now(),
      frameWindowStart: Date.now(),
      frameCount: 0,
      authTimer: null,
    };

    const authTimer = setTimeout(() => {
      if (!client.userId) ws.close(4001, 'auth timeout');
    }, AUTH_TIMEOUT_MS);
    client.authTimer = authTimer;

    ws.on('message', (data, isBinary) => {
      client.lastSeen = Date.now();
      if (isBinary) {
        fail(ws, 'bad_frame', '只接受文本帧');
        return;
      }
      if (!this.allowFrame(client)) {
        fail(ws, 'too_fast', '消息发送过快');
        return;
      }
      const text = data.toString('utf8');
      if (text.length > 16 * 1024) {
        fail(ws, 'too_large', '消息太大');
        ws.close(1009, 'too large');
        return;
      }
      void this.onMessage(client, text);
    });

    ws.on('close', () => this.onClose(client));
    ws.on('error', () => this.onClose(client));
  }

  private allowFrame(client: Client): boolean {
    const now = Date.now();
    if (now - client.frameWindowStart >= 1000) {
      client.frameWindowStart = now;
      client.frameCount = 0;
    }
    client.frameCount += 1;
    return client.frameCount <= MAX_FRAMES_PER_SECOND;
  }

  private async onMessage(client: Client, raw: string): Promise<void> {
    let message: ClientMessage;
    try {
      message = JSON.parse(raw) as ClientMessage;
    } catch {
      fail(client.ws, 'bad_json', '消息格式错误');
      return;
    }
    if (!message || typeof message.type !== 'string') {
      fail(client.ws, 'bad_message', '缺少消息类型');
      return;
    }

    if (!client.userId) {
      if (message.type !== 'auth') {
        fail(client.ws, 'need_auth', '请先通过入场票据校验');
        return;
      }
      await this.authenticate(client, message.ticket);
      return;
    }

    switch (message.type) {
      case 'auth':
        fail(client.ws, 'already_auth', '已经通过校验');
        return;
      case 'room.join':
        await this.joinRoom(client, String(message.roomId ?? ''));
        return;
      case 'room.leave':
        this.leaveRoom(client);
        return;
      case 'seat.take':
        await this.takeSeat(client, message.seatId);
        return;
      case 'seat.release':
        await this.releaseSeat(client);
        return;
      case 'chat.send':
        await this.sendChat(client, String(message.text ?? ''));
        return;
      case 'pb.control':
        await this.control(client, message.action, message.value);
        return;
      case 'pb.align':
        await this.align(client);
        return;
      case 'stage.share':
        await this.stageShare(client, Boolean(message.audio));
        return;
      case 'stage.stop':
        await this.stageStop(client);
        return;
      case 'stage.heartbeat':
        this.stageHeartbeat(client);
        return;
      case 'mod.delete':
        await this.deleteMessage(client, String(message.messageId ?? ''));
        return;
      case 'mod.mute':
        await this.mute(client, String(message.userId ?? ''), Boolean(message.muted));
        return;
      case 'ping':
        send(client.ws, { type: 'pong', t: Number(message.t ?? 0), serverTime: Date.now() });
        return;
      default:
        fail(client.ws, 'unknown_type', `不认识的消息类型：${String((message as { type?: string }).type ?? '')}`);
    }
  }

  private async authenticate(client: Client, ticket: string): Promise<void> {
    const payload = verifyToken<RoomTicketPayload>(ticket);
    if (!payload || payload.kind !== 'room' || typeof payload.uid !== 'string') {
      fail(client.ws, 'bad_ticket', '入场票据无效或已过期，请刷新页面');
      client.ws.close(4003, 'bad ticket');
      return;
    }
    const user = await prisma.user.findUnique({ where: { id: payload.uid } });
    if (!user || user.banned) {
      fail(client.ws, 'banned', '账号不可用');
      client.ws.close(4003, 'banned');
      return;
    }
    const existing = this.userClients.get(user.id);
    if (existing && existing.size >= MAX_SOCKETS_PER_USER) {
      fail(client.ws, 'too_many_sockets', '同一个账号打开的放映厅窗口太多');
      client.ws.close(1008, 'too many sockets');
      return;
    }

    client.userId = user.id;
    client.username = user.username;
    client.avatarUrl = user.avatarUrl;
    if (client.authTimer) {
      clearTimeout(client.authTimer);
      client.authTimer = null;
    }
    this.clients.add(client);
    const set = existing ?? new Set<Client>();
    set.add(client);
    this.userClients.set(user.id, set);

    send(client.ws, { type: 'auth.ok', userId: user.id, username: user.username, serverTime: Date.now() });
  }

  private stateFor(room: RoomWithHost): RoomState {
    const existing = this.rooms.get(room.id);
    if (existing) {
      existing.room = room;
      return existing;
    }
    const state: RoomState = {
      room,
      clients: new Set(),
      seats: new Map(),
      seatTimers: new Map(),
      chatTimes: new Map(),
      muted: new Set(),
      mutedLoaded: false,
      cleanupTimer: null,
      stage: { ...EMPTY_STAGE },
      stageTimer: null,
    };
    this.rooms.set(room.id, state);
    return state;
  }

  private async joinRoom(client: Client, roomId: string): Promise<void> {
    if (!roomId) {
      fail(client.ws, 'bad_room', '缺少放映厅编号');
      return;
    }
    if (client.roomId === roomId) return;

    const room = await getRoomWithHost(roomId);
    if (!room) {
      fail(client.ws, 'no_room', '放映厅不存在');
      return;
    }
    const access = await accessFor(room, { id: client.userId });
    if (!canAttend(access)) {
      fail(client.ws, 'forbidden', access === 'pending' ? '入场申请还在等待房主同意' : '你还没有入场资格');
      return;
    }

    if (client.roomId) this.leaveRoom(client);
    const state = this.stateFor(room);
    const online = new Set<string>();
    for (const other of state.clients) online.add(other.userId);
    if (
      room.hostId !== client.userId &&
      !online.has(client.userId) &&
      online.size >= room.capacity
    ) {
      fail(client.ws, 'room_full', '放映厅已经坐满了');
      return;
    }

    client.roomId = roomId;
    client.isHost = room.hostId === client.userId;
    state.clients.add(client);
    if (state.cleanupTimer) {
      clearTimeout(state.cleanupTimer);
      state.cleanupTimer = null;
    }
    if (state.seatTimers.has(client.userId)) {
      clearTimeout(state.seatTimers.get(client.userId));
      state.seatTimers.delete(client.userId);
    }
    if (!state.mutedLoaded) {
      const mutes = await prisma.roomMute.findMany({ where: { roomId }, select: { userId: true } });
      state.muted = new Set(mutes.map((row) => row.userId));
      state.mutedLoaded = true;
    }

    const snapshot = await this.buildSnapshot(state, client);
    send(client.ws, { type: 'room.snapshot', snapshot });
    await this.broadcastMembers(state);
    if (client.isHost) {
      // 放映者回来了：取消掉线计时，并把「已恢复」告诉观众
      if (state.stageTimer) {
        clearTimeout(state.stageTimer);
        state.stageTimer = null;
      }
      if (state.stage.hostLost) {
        state.stage.hostLost = false;
        state.stage.lastHeartbeatAt = Date.now();
        this.broadcastStage(state, 'sync', 'system');
      }
      await this.pushRequests(state);
    }
  }

  private leaveRoom(client: Client): void {
    if (!client.roomId) return;
    const state = this.rooms.get(client.roomId);
    client.roomId = null;
    client.isHost = false;
    if (!state) return;
    state.clients.delete(client);
    this.broadcastMembers(state);
    this.armHostLost(state);
    this.scheduleEmptyCleanup(state);
  }

  private onClose(client: Client): void {
    if (client.authTimer) clearTimeout(client.authTimer);
    this.clients.delete(client);
    if (client.userId) {
      const set = this.userClients.get(client.userId);
      if (set) {
        set.delete(client);
        if (set.size === 0) this.userClients.delete(client.userId);
      }
    }
    const state = client.roomId ? this.rooms.get(client.roomId) : null;
    client.roomId = null;
    if (!state) return;
    state.clients.delete(client);
    this.broadcastMembers(state);

    // 座位保留 20 秒，断线重连还能坐回原位
    let seated = false;
    for (const seat of state.seats.values()) {
      if (seat.userId === client.userId) seated = true;
    }
    const stillHere = [...state.clients].some((other) => other.userId === client.userId);
    if (seated && !stillHere && !state.seatTimers.has(client.userId)) {
      const timer = setTimeout(() => {
        state.seatTimers.delete(client.userId);
        for (const [seatId, seat] of state.seats) {
          if (seat.userId === client.userId) state.seats.delete(seatId);
        }
        void this.broadcastSeats(state);
        void this.broadcastMembers(state);
      }, SEAT_GRACE_MS);
      state.seatTimers.set(client.userId, timer);
    }
    this.armHostLost(state);
    this.scheduleEmptyCleanup(state);
  }

  private scheduleEmptyCleanup(state: RoomState): void {
    if (state.clients.size > 0 || state.cleanupTimer) return;
    state.cleanupTimer = setTimeout(() => {
      if (state.clients.size > 0) return;
      for (const timer of state.seatTimers.values()) clearTimeout(timer);
      if (state.stageTimer) clearTimeout(state.stageTimer);
      if (this.rooms.get(state.room.id) === state) this.rooms.delete(state.room.id);
    }, EMPTY_ROOM_CLEANUP_MS);
  }

  private async buildSnapshot(state: RoomState, client: Client): Promise<RoomSnapshot> {
    const rows = await prisma.message.findMany({
      where: { roomId: state.room.id, deletedAt: null },
      include: { user: true },
      orderBy: { createdAt: 'desc' },
      take: 60,
    });
    const messages: ChatMessage[] = rows
      .slice()
      .reverse()
      .map((row) => ({
        id: row.id,
        userId: row.userId,
        username: row.user.username,
        avatarUrl: row.user.avatarUrl,
        text: row.text,
        createdAt: row.createdAt.getTime(),
      }));

    const members = this.memberList(state);
    const pendingRequests = client.isHost ? await this.pendingFor(state.room.id) : [];
    return {
      room: roomView(state.room),
      seats: [...state.seats.values()],
      playback: parsePlayback(state.room.playbackJson),
      stage: { ...state.stage },
      messages,
      members,
      online: members.filter((member) => member.online).length,
      muted: state.muted.has(client.userId),
      canChat:
        !state.muted.has(client.userId) &&
        (state.room.status === 'scheduled' || state.room.status === 'live'),
      pendingRequests,
    };
  }

  private memberList(state: RoomState): MemberInfo[] {
    const map = new Map<string, MemberInfo>();
    for (const other of state.clients) {
      map.set(other.userId, {
        userId: other.userId,
        username: other.username,
        avatarUrl: other.avatarUrl,
        isHost: other.isHost,
        muted: state.muted.has(other.userId),
        online: true,
      });
    }
    for (const seat of state.seats.values()) {
      if (!map.has(seat.userId)) {
        map.set(seat.userId, {
          userId: seat.userId,
          username: seat.username,
          avatarUrl: seat.avatarUrl,
          isHost: seat.userId === state.room.hostId,
          muted: state.muted.has(seat.userId),
          online: false,
        });
      }
    }
    return [...map.values()].sort((a, b) => {
      if (a.isHost !== b.isHost) return a.isHost ? -1 : 1;
      if (a.online !== b.online) return a.online ? -1 : 1;
      return a.username.localeCompare(b.username, 'zh-CN');
    });
  }

  private async pendingFor(roomId: string): Promise<PendingRequest[]> {
    const rows = await prisma.joinRequest.findMany({
      where: { roomId, status: 'pending' },
      include: { user: true },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((row) => ({
      userId: row.userId,
      username: row.user.username,
      avatarUrl: row.user.avatarUrl,
      createdAt: row.createdAt.getTime(),
    }));
  }

  private broadcast(state: RoomState, message: ServerMessage): void {
    for (const client of state.clients) send(client.ws, message);
  }

  private async broadcastSeats(state: RoomState): Promise<void> {
    this.broadcast(state, { type: 'seat.update', seats: [...state.seats.values()] });
  }

  private async broadcastMembers(state: RoomState): Promise<void> {
    const members = this.memberList(state);
    this.broadcast(state, {
      type: 'room.members',
      members,
      online: members.filter((member) => member.online).length,
    });
  }

  private requireRoom(client: Client): RoomState | null {
    if (!client.roomId) {
      fail(client.ws, 'not_in_room', '请先进入放映厅');
      return null;
    }
    const state = this.rooms.get(client.roomId);
    if (!state) {
      fail(client.ws, 'not_in_room', '放映厅已关闭');
      return null;
    }
    return state;
  }

  private async takeSeat(client: Client, seatId: unknown): Promise<void> {
    const state = this.requireRoom(client);
    if (!state) return;
    if (!isSeatId(seatId, state.room.seatRows * state.room.seatCols)) {
      fail(client.ws, 'bad_seat', '座位编号不正确');
      return;
    }
    if (state.room.status !== 'scheduled' && state.room.status !== 'live') {
      fail(client.ws, 'room_closed', '放映已经结束，不能再入座');
      return;
    }

    const occupant = state.seats.get(seatId);
    if (occupant && occupant.userId !== client.userId) {
      fail(client.ws, 'seat_taken', '这个座位已经有人了');
      return;
    }
    if (occupant && occupant.userId === client.userId) return;

    for (const [id, seat] of state.seats) {
      if (seat.userId === client.userId) state.seats.delete(id);
    }
    const timer = state.seatTimers.get(client.userId);
    if (timer) {
      clearTimeout(timer);
      state.seatTimers.delete(client.userId);
    }
    state.seats.set(seatId, {
      seatId,
      userId: client.userId,
      username: client.username,
      avatarUrl: client.avatarUrl,
      isHost: client.isHost,
      since: Date.now(),
    });
    await this.broadcastSeats(state);
    await this.broadcastMembers(state);
  }

  private async releaseSeat(client: Client): Promise<void> {
    const state = this.requireRoom(client);
    if (!state) return;
    let changed = false;
    for (const [seatId, seat] of state.seats) {
      if (seat.userId === client.userId) {
        state.seats.delete(seatId);
        changed = true;
      }
    }
    if (changed) {
      await this.broadcastSeats(state);
      await this.broadcastMembers(state);
    }
  }

  private async sendChat(client: Client, raw: string): Promise<void> {
    const state = this.requireRoom(client);
    if (!state) return;
    if (state.room.status !== 'scheduled' && state.room.status !== 'live') {
      fail(client.ws, 'room_closed', '放映已经结束，聊天区关闭了');
      return;
    }
    if (state.muted.has(client.userId)) {
      fail(client.ws, 'muted', '你在这个放映厅被禁言了');
      return;
    }
    const text = raw.replace(/\s+/g, ' ').trim();
    if (!text) {
      fail(client.ws, 'empty_message', '消息不能为空');
      return;
    }
    if (text.length > MAX_MESSAGE_LENGTH) {
      fail(client.ws, 'too_long', `消息最多 ${MAX_MESSAGE_LENGTH} 个字符`);
      return;
    }
    const now = Date.now();
    const history = (state.chatTimes.get(client.userId) ?? []).filter(
      (time) => now - time < CHAT_RATE_LIMIT.windowMs,
    );
    if (history.length >= CHAT_RATE_LIMIT.count) {
      fail(client.ws, 'chat_rate', '说得太快了，歇一会儿再发');
      return;
    }
    history.push(now);
    state.chatTimes.set(client.userId, history);

    const row = await prisma.message.create({
      data: { roomId: state.room.id, userId: client.userId, text },
    });
    const message: ChatMessage = {
      id: row.id,
      userId: client.userId,
      username: client.username,
      avatarUrl: client.avatarUrl,
      text,
      createdAt: row.createdAt.getTime(),
    };
    this.broadcast(state, { type: 'chat.message', message });
  }

  private async deleteMessage(client: Client, messageId: string): Promise<void> {
    const state = this.requireRoom(client);
    if (!state) return;
    if (!client.isHost) {
      fail(client.ws, 'forbidden', '只有房主可以删除消息');
      return;
    }
    const row = await prisma.message.findFirst({ where: { id: messageId, roomId: state.room.id } });
    if (!row) {
      fail(client.ws, 'no_message', '消息不存在');
      return;
    }
    if (row.deletedAt) return;
    await prisma.message.update({
      where: { id: messageId },
      data: { deletedAt: new Date(), deletedBy: client.userId },
    });
    this.broadcast(state, { type: 'chat.deleted', messageId, by: client.username });
  }

  private async mute(client: Client, userId: string, muted: boolean): Promise<void> {
    const state = this.requireRoom(client);
    if (!state) return;
    if (!client.isHost) {
      fail(client.ws, 'forbidden', '只有房主可以禁言');
      return;
    }
    if (!userId || userId === state.room.hostId) {
      fail(client.ws, 'bad_user', '不能禁言房主');
      return;
    }
    const target = await prisma.user.findUnique({ where: { id: userId } });
    if (!target) {
      fail(client.ws, 'no_user', '这个人不在放映厅');
      return;
    }
    if (muted) {
      state.muted.add(userId);
      await prisma.roomMute.upsert({
        where: { roomId_userId: { roomId: state.room.id, userId } },
        create: { roomId: state.room.id, userId },
        update: {},
      });
    } else {
      state.muted.delete(userId);
      await prisma.roomMute.deleteMany({ where: { roomId: state.room.id, userId } });
    }
    state.mutedLoaded = true;
    for (const roomClient of this.iterUserSockets(userId)) {
      if (roomClient.roomId === state.room.id) send(roomClient.ws, { type: 'you.muted', muted });
    }
    await this.broadcastMembers(state);
    this.broadcast(state, {
      type: 'room.notice',
      text: `${target.username} ${muted ? '被房主禁言了' : '恢复了发言'}`,
      level: 'info',
    });
  }

  private *iterUserSockets(userId: string): IterableIterator<Client> {
    const set = this.userClients.get(userId);
    if (!set) return;
    for (const client of set) yield client;
  }

  private async control(current: Client, action: unknown, value: unknown): Promise<void> {
    const state = this.requireRoom(current);
    if (!state) return;
    if (!current.isHost && state.room.hostId !== current.userId) {
      fail(current.ws, 'forbidden', '只有房主可以控制播放');
      return;
    }
    if (state.room.status !== 'live' && state.room.status !== 'scheduled') {
      fail(current.ws, 'room_closed', '放映已经结束');
      return;
    }
    if (typeof action !== 'string') {
      fail(current.ws, 'bad_action', '缺少控制动作');
      return;
    }
    if (state.room.sourceKind === 'screen') {
      if (action === 'end') {
        await this.endRoom(state);
        return;
      }
      fail(current.ws, 'not_supported', '影院模式的画面由放映者在本机控制');
      return;
    }
    const isLive = state.room.sourceKind === 'live';
    const now = Date.now();
    let playback: PlaybackState = parsePlayback(state.room.playbackJson, now);

    switch (action) {
      case 'play': {
        if (state.room.status === 'scheduled') {
          await this.startRoom(state);
          return;
        }
        if (playback.playing) return;
        playback = { ...playback, version: playback.version + 1, atMs: now, playing: true };
        break;
      }
      case 'pause': {
        if (!playback.playing) return;
        playback = {
          ...playback,
          version: playback.version + 1,
          baseSec: positionAt(playback, now),
          atMs: now,
          playing: false,
        };
        break;
      }
      case 'seek': {
        if (isLive) {
          fail(current.ws, 'not_supported', '直播没有进度条');
          return;
        }
        const seconds = Number(value);
        if (!Number.isFinite(seconds) || seconds < 0) {
          fail(current.ws, 'bad_seek', '进度不正确');
          return;
        }
        const limit = state.room.sourceDuration > 0 ? state.room.sourceDuration : Number.MAX_SAFE_INTEGER;
        playback = {
          ...playback,
          version: playback.version + 1,
          baseSec: Math.round(Math.min(seconds, limit)),
          atMs: now,
        };
        break;
      }
      case 'restart': {
        playback = {
          ...playback,
          version: playback.version + 1,
          baseSec: 0,
          atMs: now,
          playing: true,
        };
        break;
      }
      case 'reload': {
        playback = {
          ...playback,
          version: playback.version + 1,
          baseSec: isLive ? 0 : positionAt(playback, now),
          atMs: now,
        };
        break;
      }
      case 'quality': {
        if (!isLive) {
          fail(current.ws, 'not_supported', '点播没有画质选项');
          return;
        }
        const qn = Number(value);
        if (![10000, 400, 250, 150].includes(qn)) {
          fail(current.ws, 'bad_quality', '画质选项不正确');
          return;
        }
        this.broadcast(state, {
          type: 'pb.state',
          playback,
          action: 'quality',
          by: current.username,
          value: qn,
        });
        return;
      }
      case 'end': {
        await this.endRoom(state);
        return;
      }
      default:
        fail(current.ws, 'bad_action', `不认识的控制动作：${action}`);
        return;
    }

    await this.saveAndBroadcast(state, playback, action, current.username);
  }

  private async align(client: Client): Promise<void> {
    const state = this.requireRoom(client);
    if (!state) return;
    const playback = parsePlayback(state.room.playbackJson, Date.now());
    send(client.ws, { type: 'pb.state', playback, action: 'align', by: 'system' });
  }

  /** 放映者按下共享：开播（如果还没开）并把舞台标成共享中。媒体本身走 LiveKit。 */
  private async stageShare(client: Client, audio: boolean): Promise<void> {
    const state = this.requireRoom(client);
    if (!state) return;
    console.log(`[stage] request room=${state.room.id} user=${client.username} host=${client.isHost}`);
    if (!client.isHost) {
      fail(client.ws, 'forbidden', '只有放映者可以共享屏幕');
      return;
    }
    if (state.room.sourceKind !== 'screen') {
      fail(client.ws, 'not_supported', '只有影院模式的放映厅可以共享屏幕');
      return;
    }
    if (state.room.status !== 'scheduled' && state.room.status !== 'live') {
      fail(client.ws, 'room_closed', '放映已经结束');
      return;
    }
    if (state.room.status === 'scheduled') {
      try {
        await this.startRoom(state);
      } catch (error) {
        fail(client.ws, 'cinema_busy', error instanceof Error ? error.message : '现在不能开始影院模式');
        return;
      }
    }
    if (state.room.status !== 'live') {
      fail(client.ws, 'room_closed', '放映还没有开始');
      return;
    }

    const now = Date.now();
    state.stage = {
      sharing: true,
      startedAt: now,
      hostLost: false,
      audio,
      lastHeartbeatAt: now,
    };
    if (state.stageTimer) {
      clearTimeout(state.stageTimer);
      state.stageTimer = null;
    }
    console.log(`[stage] share room=${state.room.id} user=${client.username} audio=${audio}`);
    this.broadcastStage(state, 'share', client.username);
  }

  /** 放映者停止共享。 */
  private async stageStop(client: Client): Promise<void> {
    const state = this.requireRoom(client);
    if (!state) return;
    if (!client.isHost) {
      fail(client.ws, 'forbidden', '只有放映者可以停止共享');
      return;
    }
    if (!state.stage.sharing && !state.stage.hostLost) return;
    if (state.stageTimer) {
      clearTimeout(state.stageTimer);
      state.stageTimer = null;
    }
    state.stage = { ...EMPTY_STAGE };
    console.log(`[stage] stop room=${state.room.id} user=${client.username}`);
    this.broadcastStage(state, 'stop', client.username);
  }

  /** 放映者心跳：15 秒收不到就认为画面断了，但保留舞台状态等它回来。 */
  private stageHeartbeat(client: Client): void {
    const state = this.requireRoom(client);
    if (!state || !client.isHost) return;
    if (state.room.sourceKind !== 'screen' || !state.stage.sharing) return;
    state.stage.lastHeartbeatAt = Date.now();
    if (state.stage.hostLost) {
      state.stage.hostLost = false;
      this.broadcastStage(state, 'sync', 'system');
    }
  }

  private broadcastStage(state: RoomState, action: 'share' | 'stop' | 'host_lost' | 'reset' | 'sync', by: string): void {
    this.broadcast(state, { type: 'stage.state', stage: { ...state.stage }, action, by });
  }

  private resetStage(state: RoomState): void {
    if (state.stageTimer) {
      clearTimeout(state.stageTimer);
      state.stageTimer = null;
    }
    if (!state.stage.sharing && !state.stage.hostLost) return;
    state.stage = { ...EMPTY_STAGE };
    this.broadcastStage(state, 'reset', 'system');
  }

  /** 放映者的最后一个连接断开后，给 15 秒重连时间。 */
  private armHostLost(state: RoomState): void {
    if (!state.stage.sharing || state.stageTimer) return;
    const hostHere = [...state.clients].some((other) => other.userId === state.room.hostId);
    if (hostHere) return;
    state.stageTimer = setTimeout(() => {
      state.stageTimer = null;
      if (!state.stage.sharing || state.stage.hostLost) return;
      const back = [...state.clients].some((other) => other.userId === state.room.hostId);
      if (back) return;
      state.stage.hostLost = true;
      state.stage.lastHeartbeatAt = null;
      console.log(`[stage] host_lost room=${state.room.id}`);
      this.broadcastStage(state, 'host_lost', 'system');
    }, STAGE_HOST_LOST_MS);
  }

  private async saveAndBroadcast(
    state: RoomState,
    playback: PlaybackState,
    action: string,
    by: string,
  ): Promise<void> {
    state.room.playbackJson = serializePlayback(playback);
    await prisma.room.update({
      where: { id: state.room.id },
      data: { playbackJson: state.room.playbackJson },
    });
    this.broadcast(state, { type: 'pb.state', playback, action, by });
  }

  async startRoom(state: RoomState): Promise<void> {
    if (state.room.sourceKind === 'screen') {
      return this.withCinemaGate(() => this.startRoomLocked(state));
    }
    return this.startRoomLocked(state);
  }

  /** 串行化影院模式开播，避免两场同时通过「是否已有影院在放」的检查。 */
  private async withCinemaGate<T>(task: () => Promise<T>): Promise<T> {
    const previous = this.cinemaGate;
    let release!: () => void;
    this.cinemaGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await task();
    } finally {
      release();
    }
  }

  private async startRoomLocked(state: RoomState): Promise<void> {
    if (state.room.status !== 'scheduled') return;
    if (state.room.sourceKind === 'screen') {
      // 全局只允许一场影院模式处于 live；B 站片源不受影响。
      const other = await prisma.room.findFirst({
        where: { sourceKind: 'screen', status: 'live', id: { not: state.room.id } },
        select: { title: true },
      });
      if (other) {
        throw new Error(`同时只能有一场影院模式放映，请等《${other.title}》结束`);
      }
    }
    const now = Date.now();
    const playback: PlaybackState = {
      version: parsePlayback(state.room.playbackJson, now).version + 1,
      baseSec: 0,
      atMs: now,
      playing: true,
    };
    state.room.status = 'live';
    state.room.startedAt = new Date(now);
    state.room.playbackJson = serializePlayback(playback);
    await prisma.room.update({
      where: { id: state.room.id },
      data: { status: 'live', startedAt: new Date(now), playbackJson: state.room.playbackJson },
    });
    this.broadcast(state, { type: 'room.status', status: 'live', room: roomView(state.room) });
    this.broadcast(state, { type: 'pb.state', playback, action: 'start', by: 'host' });
    this.scheduleEmptyCleanup(state);
  }

  async endRoom(state: RoomState): Promise<void> {
    const now = Date.now();
    const playback = parsePlayback(state.room.playbackJson, now);
    const stopped: PlaybackState = { ...playback, version: playback.version + 1, playing: false };
    state.room.status = 'ended';
    state.room.endedAt = new Date(now);
    state.room.playbackJson = serializePlayback(stopped);
    await prisma.room.update({
      where: { id: state.room.id },
      data: {
        status: 'ended',
        endedAt: new Date(now),
        playbackJson: state.room.playbackJson,
      },
    });
    for (const timer of state.seatTimers.values()) clearTimeout(timer);
    state.seatTimers.clear();
    state.seats.clear();
    this.resetStage(state);
    this.broadcast(state, { type: 'room.status', status: 'ended', room: roomView(state.room) });
    this.broadcast(state, { type: 'pb.state', playback: stopped, action: 'end', by: 'host' });
    this.broadcast(state, { type: 'seat.update', seats: [] });
    this.broadcast(state, { type: 'room.notice', text: '放映已经结束，谢谢观看', level: 'info' });
    this.scheduleEmptyCleanup(state);
  }

  async startRoomById(roomId: string): Promise<RoomView | null> {
    const room = await getRoomWithHost(roomId);
    if (!room) return null;
    const state = this.stateFor(room);
    if (state.room.status !== 'scheduled') return roomView(state.room);
    await this.startRoom(state);
    return roomView(state.room);
  }

  async endRoomById(roomId: string): Promise<RoomView | null> {
    const room = await getRoomWithHost(roomId);
    if (!room) return null;
    const state = this.stateFor(room);
    if (state.room.status === 'ended' || state.room.status === 'cancelled') return roomView(state.room);
    await this.endRoom(state);
    return roomView(state.room);
  }

  async cancelRoomById(roomId: string): Promise<RoomView | null> {
    const room = await getRoomWithHost(roomId);
    if (!room) return null;
    if (room.status !== 'scheduled') throw new Error('只有还没开始的放映可以取消');
    const now = new Date();
    await prisma.room.update({ where: { id: roomId }, data: { status: 'cancelled', endedAt: now } });
    const state = this.rooms.get(roomId);
    if (state) {
      const updated = await getRoomWithHost(roomId);
      if (updated) state.room = updated;
      this.resetStage(state);
      this.broadcast(state, {
        type: 'room.status',
        status: 'cancelled',
        room: roomView(state.room),
      });
      this.broadcast(state, { type: 'room.notice', text: '房主取消了这场放映', level: 'warn' });
      this.scheduleEmptyCleanup(state);
    }
    return roomView({ ...room, status: 'cancelled', endedAt: now });
  }

  /** HTTP 层改完房间后调用：更新运行中的房间并把新信息广播给在场的人。 */
  async refreshRoom(roomId: string, options?: { resetSeats?: boolean }): Promise<void> {
    const state = this.rooms.get(roomId);
    if (!state) return;
    const room = await getRoomWithHost(roomId);
    if (!room) return;
    state.room = room;
    if (options?.resetSeats) {
      for (const timer of state.seatTimers.values()) clearTimeout(timer);
      state.seatTimers.clear();
      state.seats.clear();
      this.broadcast(state, { type: 'seat.update', seats: [] });
    }
    this.broadcast(state, { type: 'room.updated', room: roomView(room) });
  }

  /** 审核结果推给申请人：他的页面收到后自动刷新。 */
  notifyAccess(roomId: string, userId: string, status: JoinStatus): void {
    for (const client of this.iterUserSockets(userId)) {
      send(client.ws, { type: 'room.access', roomId, status });
    }
  }
  /** 新的入场申请推给房主。 */
  async notifyRequests(roomId: string): Promise<void> {
    const state = this.rooms.get(roomId);
    if (!state) return;
    await this.pushRequests(state);
  }

  /** 找到正在某个放映厅里的连接，供 HTTP 层触发。 */
  findState(roomId: string): RoomState | undefined {
    return this.rooms.get(roomId);
  }

  private async pushRequests(state: RoomState): Promise<void> {
    const requests = await this.pendingFor(state.room.id);
    for (const client of state.clients) {
      if (client.isHost) send(client.ws, { type: 'room.requests', requests });
    }
  }

  private sweep(): void {
    const now = Date.now();
    for (const client of this.clients) {
      if (now - client.lastSeen > IDLE_TIMEOUT_MS) client.ws.terminate();
    }
    // 放映者还挂着 ws，但共享画面那边已经没心跳了
    for (const state of this.rooms.values()) {
      if (!state.stage.sharing || state.stage.hostLost) continue;
      const beat = state.stage.lastHeartbeatAt;
      if (beat && now - beat > STAGE_HOST_LOST_MS) {
        state.stage.hostLost = true;
        console.log(`[stage] heartbeat_timeout room=${state.room.id}`);
        this.broadcastStage(state, 'host_lost', 'system');
      }
    }
  }
}
