'use client';

import { useEffect, useRef, useState } from 'react';

import {
  formatClock,
  playerUrl,
  positionAt,
  type ClientMessage,
  type PlaybackState,
  type RoomStatus,
  type RoomView,
} from '@/shared/protocol';
import Countdown from './Countdown';
import Glyph from './Glyph';
import { MountainMark } from './Logo';
import type { LastAction } from './useRoomSocket';

/** 播放器加载与缓冲的补偿时间：把 iframe 的起播点往后挪一点，等画面出来刚好对上。 */
const LOAD_COMPENSATION_SEC = 1.2;
const LIVE_QUALITIES = [
  { qn: 10000, label: '原画' },
  { qn: 400, label: '蓝光' },
  { qn: 250, label: '超清' },
  { qn: 150, label: '高清' },
];

function livePost(target: Window | null, payload: Record<string, unknown>): void {
  target?.postMessage(`setPlayer-${JSON.stringify(payload)}`, '*');
}

export default function PlayerStage({
  room,
  playback,
  offset,
  isHost,
  muted,
  onToggleMuted,
  send,
  lastAction,
  status,
  alignTick,
  starting,
  ending,
  onStart,
  onEnd,
  onSync,
}: {
  room: RoomView;
  playback: PlaybackState | null;
  offset: number;
  isHost: boolean;
  muted: boolean;
  onToggleMuted: () => void;
  send: (message: ClientMessage) => void;
  lastAction: LastAction | null;
  status: RoomStatus;
  alignTick: number;
  starting: boolean;
  ending: boolean;
  onStart: () => void;
  onEnd: () => void;
  onSync: () => void;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const loadedVersionRef = useRef(-1);
  const alignRef = useRef(0);
  const appliedOffsetRef = useRef(0);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const [src, setSrc] = useState('');
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const live = room.sourceKind === 'live';

  useEffect(() => {
    if (status !== 'live' || !playback) {
      setSrc('');
      loadedVersionRef.current = -1;
      return;
    }
    const serverNowMs = Date.now() + offset;
    const action = lastAction?.action ?? '';
    const versionChanged = loadedVersionRef.current !== playback.version;
    const alignChanged = alignRef.current !== alignTick;
    const offsetShifted = Math.abs(offset - appliedOffsetRef.current) > 1.5;

    if (live) {
      if (lastAction?.action === 'quality') {
        livePost(iframeRef.current?.contentWindow ?? null, {
          type: 'switchQuality',
          value: lastAction.value,
        });
        return;
      }
      if (versionChanged && (action === 'play' || action === 'pause') && loadedVersionRef.current > 0) {
        livePost(iframeRef.current?.contentWindow ?? null, {
          type: 'play',
          value: playback.playing,
        });
        loadedVersionRef.current = playback.version;
        return;
      }
      if (!versionChanged && !alignChanged && src) return;
      setSrc(`${playerUrl(room, 0, playback.playing, mutedRef.current)}&_r=${playback.version}-${alignTick}`);
      loadedVersionRef.current = playback.version;
      alignRef.current = alignTick;
      return;
    }

    if (!versionChanged && !alignChanged && !offsetShifted && src) return;
    const target = Math.max(
      0,
      positionAt(playback, serverNowMs) + (playback.playing ? LOAD_COMPENSATION_SEC : 0),
    );
    setSrc(`${playerUrl(room, target, playback.playing, mutedRef.current)}&_r=${playback.version}-${alignTick}`);
    loadedVersionRef.current = playback.version;
    alignRef.current = alignTick;
    appliedOffsetRef.current = offset;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playback, status, alignTick, offset, live, room, lastAction]);

  useEffect(() => {
    if (!src) return;
    const win = iframeRef.current?.contentWindow ?? null;
    if (live) {
      livePost(win, { type: 'changeVolume', value: { volume: muted ? 0 : 100, disabled: muted } });
      return;
    }
    if (!playback || status !== 'live') return;
    const target = Math.max(
      0,
      positionAt(playback, Date.now() + offset) + (playback.playing ? LOAD_COMPENSATION_SEC : 0),
    );
    setSrc(`${playerUrl(room, target, playback.playing, muted)}&_r=${playback.version}-m${muted ? 1 : 0}`);
    // 只响应静音切换
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [muted]);

  const position = playback ? positionAt(playback, now + offset) : 0;
  const duration = room.sourceDuration || 0;

  const seekBy = (delta: number) => {
    if (!playback || live) return;
    send({ type: 'pb.control', action: 'seek', value: Math.max(0, position + delta) });
  };

  return (
    <div className={`stage ${status === 'live' ? 'stage--live' : ''}`}>
      <div className="screen">
        {status === 'live' && src ? (
          <iframe
            ref={iframeRef}
            className="screen__frame"
            src={src}
            title={room.title}
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
            allowFullScreen
            onLoad={() => {
              if (live && playback) {
                const win = iframeRef.current?.contentWindow ?? null;
                const apply = () => {
                  livePost(win, { type: 'play', value: playback.playing });
                  livePost(win, {
                    type: 'changeVolume',
                    value: { volume: mutedRef.current ? 0 : 100, disabled: mutedRef.current },
                  });
                };
                setTimeout(apply, 300);
                setTimeout(apply, 1500);
              }
            }}
          />
        ) : (
          <div className="screen__poster">
            {room.sourceCover ? <img src={room.sourceCover} alt="" referrerPolicy="no-referrer" /> : null}
            <div className="screen__shade" />
            <div className="screen__copy">
              <MountainMark size={120} className="screen__mountain" />
              {status === 'ended' || status === 'cancelled' ? (
                <strong>{status === 'ended' ? '已结束' : '已取消'}</strong>
              ) : (
                <>
                  <strong>等待开始</strong>
                  {!isHost ? <Countdown target={room.startAt} /> : null}
                  {isHost ? (
                    <button className="btn btn--primary btn--small" type="button" onClick={onStart} disabled={starting}>
                      {starting ? '开始中' : '开始'}
                    </button>
                  ) : null}
                </>
              )}
            </div>
          </div>
        )}

        {status === 'live' && room.sourceKind === 'video' ? (
          <div className="screen__shield" title="由放映员控制" />
        ) : null}

        {status === 'live' ? (
          <span className="screen__live">
            <i className="dot" />
            LIVE
          </span>
        ) : null}
      </div>

      <div className="stage__bar">
        <div className="stage__time">
          {live ? (
            <span>直播</span>
          ) : (
            <>
              <span>{formatClock(position)}</span>
              {duration > 0 ? <span>/ {formatClock(duration)}</span> : null}
            </>
          )}
        </div>

        <div className="stage__controls">
          {isHost && status === 'live' && !live ? (
            <>
              <button className="icon-btn" type="button" title="后退 10 秒" aria-label="后退 10 秒" onClick={() => seekBy(-10)}>
                <Glyph name="back-10" />
              </button>
              <button
                className="icon-btn icon-btn--brand"
                type="button"
                title={playback?.playing ? '暂停' : '播放'}
                aria-label={playback?.playing ? '暂停' : '播放'}
                onClick={() => send({ type: 'pb.control', action: playback?.playing ? 'pause' : 'play' })}
              >
                <Glyph name={playback?.playing ? 'pause' : 'play'} />
              </button>
              <button className="icon-btn" type="button" title="前进 10 秒" aria-label="前进 10 秒" onClick={() => seekBy(10)}>
                <Glyph name="forward-10" />
              </button>
              <button
                className="icon-btn"
                type="button"
                title="重新开始"
                aria-label="重新开始"
                onClick={() => {
                  if (window.confirm('从头播放？')) send({ type: 'pb.control', action: 'restart' });
                }}
              >
                <Glyph name="restart" />
              </button>
            </>
          ) : null}

          {isHost && status === 'live' && live ? (
            <>
              <button
                className="icon-btn icon-btn--brand"
                type="button"
                title={playback?.playing ? '暂停' : '播放'}
                aria-label={playback?.playing ? '暂停' : '播放'}
                onClick={() => send({ type: 'pb.control', action: playback?.playing ? 'pause' : 'play' })}
              >
                <Glyph name={playback?.playing ? 'pause' : 'play'} />
              </button>
              <select
                className="select--bare"
                defaultValue=""
                title="画质"
                onChange={(event) => {
                  const qn = Number(event.target.value);
                  if (qn) send({ type: 'pb.control', action: 'quality', value: qn });
                }}
              >
                <option value="">画质</option>
                {LIVE_QUALITIES.map((item) => (
                  <option key={item.qn} value={item.qn}>
                    {item.label}
                  </option>
                ))}
              </select>
            </>
          ) : null}

          <button className="icon-btn" type="button" title={muted ? '取消静音' : '静音'} aria-label={muted ? '取消静音' : '静音'} onClick={onToggleMuted}>
            <Glyph name={muted ? 'volume-off' : 'volume'} />
          </button>

          {!isHost ? (
            <button className="icon-btn" type="button" title="同步画面" aria-label="同步画面" onClick={onSync}>
              <Glyph name="refresh" />
            </button>
          ) : null}

          {isHost && status !== 'scheduled' && status !== 'ended' && status !== 'cancelled' ? (
            <button className="btn btn--danger btn--tiny" type="button" onClick={onEnd} disabled={ending}>
              {ending ? '结束中' : '结束'}
            </button>
          ) : null}
        </div>
      </div>

      {isHost && status === 'live' && !live && duration > 0 ? (
        <input
          className="stage__seek"
          type="range"
          min={0}
          max={duration}
          step={1}
          value={Math.min(duration, Math.round(position))}
          onChange={(event) => send({ type: 'pb.control', action: 'seek', value: Number(event.target.value) })}
          aria-label="播放进度"
        />
      ) : null}
    </div>
  );
}
