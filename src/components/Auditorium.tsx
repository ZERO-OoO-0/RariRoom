'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type CSSProperties } from 'react';

import { statusLabel, statusTone } from '@/lib/format';
import { bubbleText, type ChatMessage, type RoomView } from '@/shared/protocol';
import Avatar from './Avatar';
import ChatPanel from './ChatPanel';
import CinemaStage from './CinemaStage';
import Glyph from './Glyph';
import HostPanel from './HostPanel';
import MaskIcon from './MaskIcon';
import PlayerStage from './PlayerStage';
import RequestPopup from './RequestPopup';
import SeatMap, { type Bubble } from './SeatMap';
import { useRoomSocket } from './useRoomSocket';

const BUBBLE_TTL_MS = 6000;
const BUBBLE_MAX_PER_USER = 2;

interface Me {
  id: string;
  username: string;
  avatarUrl: string | null;
}

export default function Auditorium({
  initialRoom,
  isHost,
  me,
}: {
  initialRoom: RoomView;
  isHost: boolean;
  me: Me;
}) {
  const socket = useRoomSocket(initialRoom.id, true);
  const room = socket.room ?? initialRoom;
  const [muted, setMuted] = useState(false);
  const [alignTick, setAlignTick] = useState(0);
  const [chatOpen, setChatOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [theater, setTheater] = useState(false);
  const [unread, setUnread] = useState(0);
  const [starting, setStarting] = useState(false);
  const [ending, setEnding] = useState(false);
  const [decidingId, setDecidingId] = useState('');
  const [requestPopup, setRequestPopup] = useState<string | null>(null);
  const dismissedRequestsRef = useRef<Set<string>>(new Set());
  const [localNotice, setLocalNotice] = useState('');
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [draft, setDraft] = useState('');
  const auditoriumRef = useRef<HTMLElement>(null);

  const historyReadyRef = useRef(false);
  const seenRef = useRef<Set<string>>(new Set());
  const bubbleTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const chatOpenRef = useRef(false);
  chatOpenRef.current = chatOpen;

  const noticeText = localNotice || socket.notice?.text || '';

  useEffect(() => {
    if (!localNotice) return;
    const timer = setTimeout(() => setLocalNotice(''), 4000);
    return () => clearTimeout(timer);
  }, [localNotice]);

  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setTheater(false);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    if (socket.status !== 'open' || historyReadyRef.current) return;
    for (const message of socket.messages) seenRef.current.add(message.id);
    historyReadyRef.current = true;
  }, [socket.status, socket.messages]);

  useEffect(() => {
    if (!historyReadyRef.current) return;
    for (const message of socket.messages) {
      if (seenRef.current.has(message.id)) continue;
      seenRef.current.add(message.id);
      if (message.userId !== me.id && !chatOpenRef.current) setUnread((value) => value + 1);
      const bubble: Bubble = {
        id: message.id,
        userId: message.userId,
        text: bubbleText(message.text),
        at: Date.now(),
      };
      setBubbles((current) => {
        const mine = current.filter((item) => item.userId === message.userId);
        const drop = mine.length >= BUBBLE_MAX_PER_USER ? new Set(mine.slice(0, mine.length - 1).map((item) => item.id)) : null;
        const kept = current.filter((item) => !drop?.has(item.id));
        return [...kept, bubble].slice(-15);
      });
      const timer = setTimeout(() => {
        setBubbles((current) => current.filter((item) => item.id !== bubble.id));
        bubbleTimersRef.current.delete(bubble.id);
      }, BUBBLE_TTL_MS);
      bubbleTimersRef.current.set(bubble.id, timer);
    }
  }, [socket.messages, me.id]);

  useEffect(() => {
    const timers = bubbleTimersRef.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  useEffect(() => {
    if (!isHost || !room.needsApproval) {
      setRequestPopup(null);
      return;
    }
    const pending = socket.pendingRequests;
    if (pending.length === 0) {
      setRequestPopup(null);
      return;
    }
    if (requestPopup && pending.some((item) => item.userId === requestPopup)) return;
    const next = pending.find((item) => !dismissedRequestsRef.current.has(item.userId));
    setRequestPopup(next?.userId ?? null);
  }, [socket.pendingRequests, isHost, room.needsApproval, requestPopup]);

  const dismissRequests = () => {
    for (const request of socket.pendingRequests) {
      dismissedRequestsRef.current.add(request.userId);
    }
    setRequestPopup(null);
  };

  const lifecycle = async (action: 'start' | 'end') => {
    if (action === 'start') setStarting(true);
    else setEnding(true);
    try {
      const response = await fetch(`/api/rooms/${room.id}/lifecycle`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? '操作失败');
    } catch (error) {
      setLocalNotice(error instanceof Error ? error.message : '操作失败');
    } finally {
      setStarting(false);
      setEnding(false);
    }
  };

  const decide = async (userId: string, decision: 'approve' | 'reject') => {
    setDecidingId(userId);
    try {
      const response = await fetch(`/api/rooms/${room.id}/requests/${encodeURIComponent(userId)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? '操作失败');
    } catch (error) {
      setLocalNotice(error instanceof Error ? error.message : '操作失败');
    } finally {
      setDecidingId('');
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      setLocalNotice('链接已复制');
    } catch {
      setLocalNotice('复制失败');
    }
  };

  const toggleTheater = async () => {
    if (theater) {
      if (document.fullscreenElement) await document.exitFullscreen();
      setTheater(false);
      return;
    }
    setTheater(true);
    setManageOpen(false);
    setChatOpen(true);
    try {
      await auditoriumRef.current?.requestFullscreen();
    } catch {
      setTheater(true);
    }
  };

  const sync = () => {
    setAlignTick((value) => value + 1);
    socket.send({ type: 'pb.align' });
  };

  const sendQuick = () => {
    const text = draft.trim();
    if (!text || !socket.canChat) return;
    socket.send({ type: 'chat.send', text });
    setDraft('');
  };

  const isEnded = room.status === 'ended' || room.status === 'cancelled';
  const canSit = socket.status === 'open' && !isEnded;

  if (socket.status === 'error') {
    return (
      <main className="error-page">
        <p>{socket.error || '连接失败'}</p>
        <div className="error-page__actions">
          <button type="button" className="btn btn--primary" onClick={() => socket.reconnect()}>
            重试
          </button>
          <Link className="btn btn--soft" href="/">
            返回
          </Link>
        </div>
      </main>
    );
  }

  const chatMessages: ChatMessage[] = socket.messages;
  const popupRequest = requestPopup
    ? socket.pendingRequests.find((item) => item.userId === requestPopup) ?? null
    : null;
  const popupExtra = popupRequest
    ? socket.pendingRequests.filter((item) => item.userId !== popupRequest.userId).length
    : 0;

  return (
    <main
      className={`auditorium ${chatOpen ? 'is-chat' : ''} ${manageOpen ? 'is-manage' : ''} ${theater ? 'is-theater' : ''}`}
      ref={auditoriumRef}
      style={
        {
          '--seat-rows': String(room.seatRows),
          '--seat-cols': String(room.seatCols),
        } as CSSProperties
      }
    >
      <header className="hallbar">
        <div className="hallbar__left">
          <Link href="/" className="icon-btn" aria-label="返回大厅" title="返回大厅">
            <MaskIcon name="arrow-left" />
          </Link>
          <span className={`badge badge--${statusTone(room.status)}`}>
            {room.status === 'live' ? <i className="dot" /> : null}
            {statusLabel(room.status)}
          </span>
          <h1>{room.title}</h1>
          <span className="hallbar__host">
            <Avatar name={room.hostName} src={room.hostAvatarUrl} size={20} />
            {room.hostName}
          </span>
        </div>

        <div className="hallbar__actions">
          <span className="hallbar__online">
            <i className="dot" />
            {socket.online}
          </span>
          <button type="button" className="icon-btn" onClick={copyLink} aria-label="复制链接" title="复制链接">
            <MaskIcon name="link" />
          </button>
          {isHost ? (
            <button
              type="button"
              className={`icon-btn ${manageOpen ? 'is-active' : ''}`}
              onClick={() => {
                setManageOpen((value) => !value);
                setChatOpen(false);
              }}
              aria-label="管理"
              title="管理"
            >
              <MaskIcon name="gear" />
              {socket.pendingRequests.length > 0 ? (
                <b className="icon-btn__count">{socket.pendingRequests.length > 9 ? '9+' : socket.pendingRequests.length}</b>
              ) : null}
            </button>
          ) : null}
          <button
            type="button"
            className={`icon-btn ${chatOpen ? 'is-active' : ''}`}
            onClick={() => {
              setChatOpen(true);
              setManageOpen(false);
              setUnread(0);
            }}
            aria-label="聊天"
            title="聊天"
          >
            <MaskIcon name="chat-dots_new" />
            {unread > 0 ? <b className="icon-btn__count">{unread > 9 ? '9+' : unread}</b> : null}
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => void toggleTheater()}
            aria-label={theater ? '退出全屏' : '全屏'}
            title={theater ? '退出全屏' : '全屏'}
          >
            <Glyph name={theater ? 'shrink' : 'expand'} />
          </button>
        </div>
      </header>

      <div className="auditorium__body">
        <section className="hall">
          {room.sourceKind === 'screen' ? (
            <CinemaStage
              room={room}
              stage={socket.stage}
              status={room.status}
              isHost={isHost}
              muted={muted}
              onToggleMuted={() => setMuted((value) => !value)}
              send={socket.send}
              ending={ending}
              onEnd={() => void lifecycle('end')}
              notice={socket.notice}
            />
          ) : (
            <PlayerStage
              room={room}
              playback={socket.playback}
              offset={socket.offset}
              isHost={isHost}
              muted={muted}
              onToggleMuted={() => setMuted((value) => !value)}
              send={socket.send}
              lastAction={socket.lastAction}
              status={room.status}
              alignTick={alignTick}
              starting={starting}
              ending={ending}
              onStart={() => void lifecycle('start')}
              onEnd={() => void lifecycle('end')}
              onSync={sync}
            />
          )}

          <div className="hall__seats">
            <SeatMap
              seats={socket.seats}
              meId={me.id}
              hostId={room.hostId}
              bubbles={bubbles}
              rows={room.seatRows}
              cols={room.seatCols}
              canSit={canSit}
              onTake={(seatId) => socket.send({ type: 'seat.take', seatId })}
              onLeave={() => socket.send({ type: 'seat.release' })}
            />
          </div>

          {!chatOpen && !theater && !isEnded ? (
            <div className="quick-composer">
              <Avatar name={me.username} src={me.avatarUrl} size={26} />
              <input
                className="input"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    sendQuick();
                  }
                }}
                placeholder={socket.muted ? '已被禁言' : socket.canChat ? '说点什么' : '不可发言'}
                disabled={!socket.canChat}
                maxLength={200}
              />
              <button
                type="button"
                className="icon-btn icon-btn--brand"
                onClick={sendQuick}
                disabled={!socket.canChat || !draft.trim()}
                aria-label="发送"
              >
                <Glyph name="send" />
              </button>
            </div>
          ) : null}
        </section>

        <div
          className={`auditorium__scrim ${chatOpen ? 'is-open' : ''}`}
          onClick={() => setChatOpen(false)}
        />

        <ChatPanel
          roomStatus={room.status}
          messages={chatMessages}
          members={socket.members}
          meId={me.id}
          isHost={isHost}
          canChat={socket.canChat}
          muted={socket.muted}
          pendingRequests={socket.pendingRequests}
          open={chatOpen}
          fixed={theater}
          onClose={() => setChatOpen(false)}
          onSend={(text) => socket.send({ type: 'chat.send', text })}
          onDelete={(messageId) => socket.send({ type: 'mod.delete', messageId })}
          onMute={(userId, value) => socket.send({ type: 'mod.mute', userId, muted: value })}
          onApprove={(userId) => void decide(userId, 'approve')}
          onReject={(userId) => void decide(userId, 'reject')}
        />

        {isHost && manageOpen ? (
          <HostPanel
            room={room}
            pending={socket.pendingRequests}
            onClose={() => setManageOpen(false)}
            onApprove={(userId) => void decide(userId, 'approve')}
            onReject={(userId) => void decide(userId, 'reject')}
          />
        ) : null}
      </div>

      {socket.status !== 'open' ? (
        <div className="connbar">{socket.status === 'connecting' ? '连接中' : '重连中'}</div>
      ) : null}

      {noticeText ? (
        <div className="toast" role="status">
          {noticeText}
        </div>
      ) : null}

      {popupRequest ? (
        <RequestPopup
          request={popupRequest}
          extra={popupExtra}
          busy={decidingId === popupRequest.userId}
          onApprove={() => void decide(popupRequest.userId, 'approve')}
          onReject={() => void decide(popupRequest.userId, 'reject')}
          onDismiss={dismissRequests}
        />
      ) : null}
    </main>
  );
}
