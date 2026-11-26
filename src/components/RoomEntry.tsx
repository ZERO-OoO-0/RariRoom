'use client';

import { useEffect, useState } from 'react';

import { formatDateTime, statusLabel, statusTone } from '@/lib/format';
import type { JoinStatus, RoomView } from '@/shared/protocol';
import Auditorium from './Auditorium';
import Avatar from './Avatar';
import MaskIcon from './MaskIcon';

interface Me {
  id: string;
  username: string;
  avatarUrl: string | null;
}

export default function RoomEntry({
  room,
  access: initialAccess,
  isHost,
  me,
}: {
  room: RoomView;
  access: JoinStatus;
  isHost: boolean;
  me: Me;
}) {
  const [access, setAccess] = useState<JoinStatus>(initialAccess);
  const [entered, setEntered] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');

  const ended = room.status === 'ended';
  const cancelled = room.status === 'cancelled';

  useEffect(() => {
    if (access !== 'pending') return;
    let stopped = false;
    const poll = async () => {
      if (stopped) return;
      try {
        const response = await fetch(`/api/rooms/${room.id}/access`, { cache: 'no-store' });
        const payload = (await response.json()) as { status?: JoinStatus; error?: string };
        if (!response.ok) throw new Error(payload.error ?? '读取失败');
        if (payload.status && payload.status !== 'pending') {
          setAccess(payload.status);
          return;
        }
      } catch (cause) {
        if (!stopped) setError(cause instanceof Error ? cause.message : '读取失败');
      }
      if (!stopped) setTimeout(poll, 3000);
    };
    const timer = setTimeout(poll, 1500);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [access, room.id]);

  const apply = async () => {
    setApplying(true);
    setError('');
    try {
      const response = await fetch(`/api/rooms/${room.id}/join`, { method: 'POST' });
      const payload = (await response.json()) as { status?: JoinStatus; error?: string };
      if (!response.ok) throw new Error(payload.error ?? '申请失败');
      setAccess(payload.status ?? 'pending');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '申请失败');
    } finally {
      setApplying(false);
    }
  };

  if (entered) {
    return <Auditorium initialRoom={room} isHost={isHost} me={me} />;
  }

  const canEnter = access === 'open' || access === 'host' || access === 'approved' || ended;

  return (
    <main className="entry">
      <div className="entry-card">
        <div className="entry-card__cover">
          {room.sourceCover ? <img src={room.sourceCover} alt="" referrerPolicy="no-referrer" /> : <span />}
          <span className={`badge badge--${statusTone(room.status)}`}>
            {room.status === 'live' ? <i className="dot" /> : null}
            {statusLabel(room.status)}
          </span>
          {room.sourceKind === 'screen' ? <span className="entry-card__mode">影院模式</span> : null}
        </div>

        <div className="entry-card__body">
          <h1>{room.title}</h1>
          <p className="entry-card__source">{room.sourceTitle}</p>

          <div className="entry-card__meta">
            <span>
              <Avatar name={room.hostName} src={room.hostAvatarUrl} size={22} />
              {room.hostName}
            </span>
            <span>
              <MaskIcon name="calendar-check" />
              {formatDateTime(room.startAt)}
            </span>
            <span>{room.capacity} 人</span>
            {room.needsApproval ? <span>审核</span> : null}
          </div>

          {room.note ? <p className="entry-card__note">{room.note}</p> : null}
          {error ? <p className="form-error">{error}</p> : null}

          {cancelled ? (
            <p className="entry-card__wait">已取消</p>
          ) : !ended && access === 'pending' ? (
            <p className="entry-card__wait">
              <span className="spinner" aria-hidden="true" />
              等待房主
            </p>
          ) : !ended && access === 'rejected' ? (
            <div className="entry-card__wait">
              <span>房主拒绝</span>
              <button type="button" className="btn btn--soft btn--small" onClick={() => void apply()} disabled={applying}>
                重试
              </button>
            </div>
          ) : canEnter ? (
            <button type="button" className="btn btn--primary btn--wide" onClick={() => setEntered(true)}>
              进入
            </button>
          ) : (
            <button type="button" className="btn btn--primary btn--wide" onClick={() => void apply()} disabled={applying}>
              申请入场
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
