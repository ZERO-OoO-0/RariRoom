'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import type {
  ChatMessage,
  ClientMessage,
  JoinStatus,
  MemberInfo,
  PendingRequest,
  PlaybackState,
  RoomSnapshot,
  RoomView,
  SeatOccupant,
  ServerMessage,
  StageState,
} from '@/shared/protocol';
import { EMPTY_STAGE } from '@/shared/protocol';

export interface LastAction {
  action: string;
  by: string;
  at: number;
  value?: number;
}

export interface RoomSocket {
  status: 'idle' | 'connecting' | 'open' | 'closed' | 'error';
  error: string;
  room: RoomView | null;
  playback: PlaybackState | null;
  stage: StageState;
  seats: SeatOccupant[];
  members: MemberInfo[];
  messages: ChatMessage[];
  pendingRequests: PendingRequest[];
  online: number;
  muted: boolean;
  canChat: boolean;
  notice: { text: string; level: 'info' | 'warn'; id: number } | null;
  lastAction: LastAction | null;
  offset: number;
  send: (message: ClientMessage) => void;
  reconnect: () => void;
}

interface SocketState {
  room: RoomView | null;
  playback: PlaybackState | null;
  stage: StageState;
  seats: SeatOccupant[];
  members: MemberInfo[];
  messages: ChatMessage[];
  pendingRequests: PendingRequest[];
  online: number;
  muted: boolean;
  canChat: boolean;
}

const EMPTY: SocketState = {
  room: null,
  playback: null,
  stage: EMPTY_STAGE,
  seats: [],
  members: [],
  messages: [],
  pendingRequests: [],
  online: 0,
  muted: false,
  canChat: false,
};

function applySnapshot(snapshot: RoomSnapshot): SocketState {
  return {
    room: snapshot.room,
    playback: snapshot.playback,
    stage: snapshot.stage ?? EMPTY_STAGE,
    seats: snapshot.seats,
    members: snapshot.members,
    messages: snapshot.messages,
    pendingRequests: snapshot.pendingRequests,
    online: snapshot.online,
    muted: snapshot.muted,
    canChat: snapshot.canChat,
  };
}

export function useRoomSocket(roomId: string, enabled: boolean): RoomSocket {
  const [state, setState] = useState<SocketState>(EMPTY);
  const [status, setStatus] = useState<RoomSocket['status']>('idle');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<{ text: string; level: 'info' | 'warn'; id: number } | null>(null);
  const [lastAction, setLastAction] = useState<LastAction | null>(null);
  const [offset, setOffset] = useState(0);
  const [attemptKey, setAttemptKey] = useState(0);

  const socketRef = useRef<WebSocket | null>(null);
  const offsetRef = useRef(0);
  const bestRttRef = useRef(Number.POSITIVE_INFINITY);
  const closedByUsRef = useRef(false);

  const reconnect = useCallback(() => {
    bestRttRef.current = Number.POSITIVE_INFINITY;
    setAttemptKey((value) => value + 1);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    closedByUsRef.current = false;
    setStatus('connecting');
    setError('');

    let disposed = false;
    let socket: WebSocket | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let retries = 0;

    const cleanup = () => {
      if (pingTimer) clearInterval(pingTimer);
      pingTimer = null;
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
      if (socket) {
        socket.onopen = null;
        socket.onmessage = null;
        socket.onclose = null;
        socket.onerror = null;
        socket.close();
      }
      socket = null;
      socketRef.current = null;
    };

    const connect = async () => {
      if (disposed) return;
      cleanup();
      setStatus('connecting');
      let ticket: string;
      try {
        const response = await fetch('/api/realtime/ticket', { method: 'POST' });
        const payload = (await response.json()) as { ticket?: string; error?: string };
        if (!response.ok || !payload.ticket) throw new Error(payload.error ?? '入场票据获取失败');
        ticket = payload.ticket;
      } catch (cause) {
        if (disposed) return;
        setStatus('error');
        setError(cause instanceof Error ? cause.message : '入场票据获取失败');
        return;
      }
      if (disposed) return;

      const wsUrl = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
      socket = new WebSocket(wsUrl);
      socketRef.current = socket;

      const post = (message: ClientMessage) => {
        if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
      };

      socket.onopen = () => {
        post({ type: 'auth', ticket });
      };

      socket.onmessage = (event) => {
        const message = JSON.parse(String(event.data)) as ServerMessage;
        switch (message.type) {
          case 'auth.ok': {
            retries = 0;
            post({ type: 'room.join', roomId });
            post({ type: 'ping', t: Date.now() });
            pingTimer = setInterval(() => post({ type: 'ping', t: Date.now() }), 15_000);
            break;
          }
          case 'room.snapshot':
            setState(applySnapshot(message.snapshot));
            setStatus('open');
            break;
          case 'seat.update':
            setState((current) => ({ ...current, seats: message.seats }));
            break;
          case 'room.members':
            setState((current) => ({
              ...current,
              members: message.members,
              online: message.online,
            }));
            break;
          case 'pb.state':
            setState((current) => ({ ...current, playback: message.playback }));
            setLastAction({ action: message.action, by: message.by, at: Date.now(), value: message.value });
            break;
          case 'stage.state':
            setState((current) => ({ ...current, stage: message.stage }));
            break;
          case 'chat.message':
            setState((current) =>
              current.messages.some((item) => item.id === message.message.id)
                ? current
                : { ...current, messages: [...current.messages, message.message].slice(-200) },
            );
            break;
          case 'chat.deleted':
            setState((current) => ({
              ...current,
              messages: current.messages.filter((item) => item.id !== message.messageId),
            }));
            break;
          case 'room.status':
            setState((current) => ({
              ...current,
              room: message.room,
              canChat:
                current.canChat &&
                (message.status === 'scheduled' || message.status === 'live'),
            }));
            break;
          case 'room.updated':
            setState((current) => ({ ...current, room: message.room }));
            break;
          case 'room.requests':
            setState((current) => ({ ...current, pendingRequests: message.requests }));
            break;
          case 'you.muted':
            setState((current) => ({
              ...current,
              muted: message.muted,
              canChat:
                !message.muted &&
                (current.room?.status === 'scheduled' || current.room?.status === 'live'),
            }));
            setNotice({
              text: message.muted ? '你被房主禁言了' : '房主恢复了你的发言',
              level: message.muted ? 'warn' : 'info',
              id: Date.now(),
            });
            break;
          case 'room.access':
            if (message.roomId === roomId && message.status === 'approved') window.location.reload();
            break;
          case 'room.notice':
            setNotice({ text: message.text, level: message.level, id: Date.now() });
            break;
          case 'pong': {
            const now = Date.now();
            const rtt = now - message.t;
            const sample = message.serverTime - (message.t + now) / 2;
            if (rtt >= 0 && rtt < bestRttRef.current) {
              bestRttRef.current = rtt;
              offsetRef.current = sample;
              setOffset(sample);
            }
            break;
          }
          case 'error':
            setNotice({ text: message.message, level: 'warn', id: Date.now() });
            if (message.code === 'forbidden' || message.code === 'room_full' || message.code === 'banned') {
              setError(message.message);
              setStatus('error');
            }
            break;
        }
      };

      socket.onerror = () => {
        if (!disposed) setStatus('closed');
      };

      socket.onclose = (event) => {
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = null;
        if (disposed || closedByUsRef.current) return;
        if (event.code === 4001 || event.code === 4003) {
          setStatus('error');
          setError('入场校验失败，请刷新页面重新进入');
          return;
        }
        setStatus('closed');
        if (retries < 6) {
          retries += 1;
          retryTimer = setTimeout(() => void connect(), Math.min(8000, 1200 * retries));
        }
      };
    };

    void connect();

    return () => {
      disposed = true;
      closedByUsRef.current = true;
      cleanup();
    };
  }, [roomId, enabled, attemptKey]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4500);
    return () => clearTimeout(timer);
  }, [notice]);

  const send = useCallback((message: ClientMessage) => {
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }, []);

  return {
    status,
    error,
    ...state,
    notice,
    lastAction,
    offset,
    send,
    reconnect,
  };
}
