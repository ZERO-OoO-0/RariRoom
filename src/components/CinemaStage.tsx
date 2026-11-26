'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LocalAudioTrack,
  LocalVideoTrack,
  Room,
  RoomEvent,
  Track,
  type RemoteTrack,
} from 'livekit-client';

import { MountainMark } from './Logo';
import Glyph from './Glyph';
import Countdown from './Countdown';
import { formatClock } from '@/shared/protocol';
import type { ClientMessage, RoomStatus, RoomView, StageState } from '@/shared/protocol';

const HEARTBEAT_MS = 5_000;

interface Props {
  room: RoomView;
  stage: StageState;
  status: RoomStatus;
  isHost: boolean;
  muted: boolean;
  onToggleMuted: () => void;
  send: (message: ClientMessage) => void;
  ending: boolean;
  onEnd: () => void;
  notice: { text: string; level: 'info' | 'warn'; id: number } | null;
}

type Phase = 'idle' | 'preparing' | 'connecting' | 'live';
type Connection = 'off' | 'connecting' | 'connected' | 'reconnecting' | 'failed';

interface Credentials {
  url: string;
  token: string;
}

async function fetchCredentials(roomId: string): Promise<Credentials> {
  const response = await fetch(`/api/rooms/${roomId}/livekit`, { method: 'POST' });
  const body = (await response.json().catch(() => ({}))) as { url?: string; token?: string; error?: string };
  if (!response.ok || !body.url || !body.token) {
    throw new Error(body.error || '无法获取放映画面凭证');
  }
  return { url: body.url, token: body.token };
}

function mediaError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError') return '你取消了共享，或浏览器没有授予屏幕共享权限';
  if (name === 'NotSupportedError') return '当前浏览器不支持共享标签页，请使用 Chrome 或 Edge';
  if (name === 'NotFoundError') return '没有找到可以共享的屏幕';
  if (name === 'NotReadableError') return '屏幕正在被其他程序占用，请关闭后重试';
  return error instanceof Error ? error.message : '共享失败，请重试';
}

function livekitError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/permission/i.test(message)) return '没有推流权限，请确认你是放映者';
  if (/websocket|connect|network|timeout/i.test(message)) {
    return '连不上放映服务器（LiveKit），请检查 RARIROOM_LIVEKIT_URL 与服务器端口';
  }
  return `放映画面连接失败：${message}`;
}

/**
 * 影院模式的舞台。
 *
 * 画面与声音走 LiveKit：放映者共享一个浏览器标签页并 publish，观众只 subscribe。
 * 座位、聊天、谁在房仍由原来的 WebSocket 负责；这里只把「有没有在共享」同步给服务端。
 */
export default function CinemaStage({
  room,
  stage,
  status,
  isHost,
  muted,
  onToggleMuted,
  send,
  ending,
  onEnd,
  notice,
}: Props) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [connection, setConnection] = useState<Connection>('off');
  const [error, setError] = useState('');
  const [audioShared, setAudioShared] = useState<boolean | null>(null);
  const [previewStream, setPreviewStream] = useState<MediaStream | null>(null);
  const [needsGesture, setNeedsGesture] = useState(false);
  const [reconnectTick, setReconnectTick] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [sharedAt, setSharedAt] = useState<number | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const previewRef = useRef<HTMLVideoElement | null>(null);
  const roomRef = useRef<Room | null>(null);
  const viewerRoomRef = useRef<Room | null>(null);
  const viewerStreamRef = useRef<MediaStream | null>(null);
  const localTracksRef = useRef<Array<LocalVideoTrack | LocalAudioTrack>>([]);
  const captureRef = useRef<MediaStream | null>(null);
  const stoppingRef = useRef(false);
  const startingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // 共享时长每秒走一格；用本地时间戳，避免和服务器时钟有偏差
  useEffect(() => {
    if (!stage.sharing) {
      setSharedAt(null);
      return;
    }
    setSharedAt((current) => current ?? Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [stage.sharing]);

  // 放映者本地预览
  useEffect(() => {
    const element = previewRef.current;
    if (element) element.srcObject = previewStream;
  }, [previewStream, phase]);

  // 观众静音
  useEffect(() => {
    const element = videoRef.current;
    if (element) element.muted = muted;
  }, [muted, stage.sharing, stage.hostLost]);

  const stopShare = useCallback(
    async (notify: boolean) => {
      if (stoppingRef.current) return;
      stoppingRef.current = true;
      const livekit = roomRef.current;
      roomRef.current = null;
      try {
        if (livekit) {
          if (localTracksRef.current.length > 0) {
            await livekit.localParticipant.unpublishTracks(localTracksRef.current);
          }
          await livekit.disconnect();
        }
      } catch {
        // 断开失败不影响本地清理
      }
      for (const track of localTracksRef.current) {
        try {
          track.stop();
        } catch {
          // 已经停掉的轨道
        }
      }
      localTracksRef.current = [];
      for (const track of captureRef.current?.getTracks() ?? []) track.stop();
      captureRef.current = null;
      if (mountedRef.current) {
        setPreviewStream(null);
        setPhase('idle');
        setAudioShared(null);
        setError('');
      }
      if (notify) send({ type: 'stage.stop' });
      stoppingRef.current = false;
    },
    [send],
  );

  // 放映者开始共享
  const startShare = useCallback(async () => {
    if (startingRef.current || phase === 'preparing' || phase === 'connecting') return;
    startingRef.current = true;
    setError('');
    setPhase('preparing');
    let capture: MediaStream | null = null;
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        throw new DOMException('NotSupportedError', 'NotSupportedError');
      }
      capture = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          frameRate: { ideal: 30, max: 30 },
        },
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      const video = capture.getVideoTracks()[0];
      if (!video) throw new Error('共享的标签页没有画面');
      // 屏幕内容以文字为主，detail 能让编码器保住清晰度
      video.contentHint = 'detail';
      captureRef.current = capture;
      setPreviewStream(new MediaStream([video]));
      setAudioShared(capture.getAudioTracks().length > 0);
      video.addEventListener('ended', () => {
        void stopShare(true);
      });

      setPhase('connecting');
      const credentials = await fetchCredentials(room.id);
      const livekit = new Room({ adaptiveStream: true, dynacast: true });
      roomRef.current = livekit;
      livekit.on(RoomEvent.Disconnected, () => {
        if (roomRef.current === livekit && mountedRef.current) {
          setError('与放映服务器的连接断开了，请停止共享后重试');
          setPhase('idle');
        }
      });
      await livekit.connect(credentials.url, credentials.token);

      const localVideo = new LocalVideoTrack(video, undefined, true);
      localTracksRef.current = [localVideo];
      await livekit.localParticipant.publishTrack(localVideo, {
        name: 'screen',
        source: Track.Source.ScreenShare,
        simulcast: false,
        degradationPreference: 'maintain-resolution',
        screenShareEncoding: { maxBitrate: 2_500_000, maxFramerate: 30 },
      });

      const audio = capture.getAudioTracks()[0];
      if (audio) {
        const localAudio = new LocalAudioTrack(audio, undefined, true);
        localTracksRef.current.push(localAudio);
        await livekit.localParticipant.publishTrack(localAudio, {
          name: 'screen-audio',
          source: Track.Source.ScreenShareAudio,
        });
      }

      if (!mountedRef.current) return;
      setPhase('live');
      send({ type: 'stage.share', audio: capture.getAudioTracks().length > 0 });
      startingRef.current = false;
    } catch (caught) {
      for (const track of capture?.getTracks() ?? []) track.stop();
      captureRef.current = null;
      if (roomRef.current) {
        try {
          await roomRef.current.disconnect();
        } catch {
          // 已经断开
        }
        roomRef.current = null;
      }
      for (const track of localTracksRef.current) track.stop();
      localTracksRef.current = [];
      startingRef.current = false;
      if (!mountedRef.current) return;
      setPreviewStream(null);
      setPhase('idle');
      setAudioShared(null);
      setError(mediaError(caught));
    }
  }, [phase, room.id, send, stopShare]);

  // 放映者心跳：服务端 15 秒收不到就把画面标成掉线
  useEffect(() => {
    if (!isHost || !stage.sharing) return;
    const timer = setInterval(() => send({ type: 'stage.heartbeat' }), HEARTBEAT_MS);
    return () => clearInterval(timer);
  }, [isHost, stage.sharing, send]);

  // stage.share 可能赶上 WebSocket 重连而丢失：没收到服务端确认就重发几次
  useEffect(() => {
    if (!isHost || phase !== 'live' || stage.sharing) return;
    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;
      if (attempts > 5) {
        clearInterval(timer);
        if (mountedRef.current) setError('共享状态没有同步到服务器，请刷新页面后重试');
        return;
      }
      send({ type: 'stage.share', audio: audioShared ?? false });
    }, 2_000);
    return () => clearInterval(timer);
  }, [isHost, phase, stage.sharing, audioShared, send]);

  // 服务端拒绝（例如已有另一场影院在放）时，停掉本地共享并显示原因
  useEffect(() => {
    if (!notice || !notice.text.includes('影院模式')) return;
    if (phase !== 'live' && !previewStream) return;
    void stopShare(false).then(() => {
      if (mountedRef.current) setError(notice.text);
    });
  }, [notice, phase, previewStream, stopShare]);

  // 房间被结束时，放映者这边也停掉采集
  useEffect(() => {
    if (isHost && phase === 'live' && (status === 'ended' || status === 'cancelled')) {
      void stopShare(false);
    }
  }, [isHost, phase, status, stopShare]);

  useEffect(() => {
    return () => {
      void stopShare(false);
    };
  }, [stopShare]);

  // 观众连接媒体服务器
  useEffect(() => {
    if (isHost || !stage.sharing || stage.hostLost) {
      setConnection('off');
      return;
    }
    let cancelled = false;
    let livekit: Room | null = null;

    const connect = async () => {
      setConnection('connecting');
      setError('');
      try {
        const credentials = await fetchCredentials(room.id);
        if (cancelled) return;
        livekit = new Room({ adaptiveStream: true, dynacast: true });
        viewerRoomRef.current = livekit;

        const attach = (track: RemoteTrack) => {
          if (cancelled) return;
          const element = videoRef.current;
          if (!element) return;
          const stream = viewerStreamRef.current ?? new MediaStream();
          viewerStreamRef.current = stream;
          if (!stream.getTracks().some((item) => item.id === track.mediaStreamTrack.id)) {
            stream.addTrack(track.mediaStreamTrack);
          }
          element.srcObject = stream;
          void element
            .play()
            .then(() => setNeedsGesture(false))
            .catch(() => setNeedsGesture(true));
        };

        livekit.on(RoomEvent.TrackSubscribed, (track) => {
          if (track.kind === Track.Kind.Video || track.kind === Track.Kind.Audio) attach(track);
        });
        livekit.on(RoomEvent.TrackUnsubscribed, (track) => {
          const stream = viewerStreamRef.current;
          if (!stream) return;
          stream.removeTrack(track.mediaStreamTrack);
          if (stream.getTracks().length === 0) setNeedsGesture(false);
          if (track.kind === Track.Kind.Video) setConnection('failed');
        });
        livekit.on(RoomEvent.Reconnecting, () => setConnection('reconnecting'));
        livekit.on(RoomEvent.Reconnected, () => setConnection('connected'));
        livekit.on(RoomEvent.Disconnected, () => {
          if (!cancelled) setConnection('failed');
        });

        await livekit.connect(credentials.url, credentials.token);
        if (cancelled) {
          await livekit.disconnect();
          return;
        }
        setConnection('connected');
      } catch (caught) {
        if (!cancelled) {
          setConnection('failed');
          setError(livekitError(caught));
        }
      }
    };

    void connect();
    return () => {
      cancelled = true;
      viewerRoomRef.current = null;
      viewerStreamRef.current = null;
      setConnection('off');
      if (livekit) void livekit.disconnect();
    };
  }, [isHost, stage.sharing, stage.hostLost, room.id, reconnectTick]);

  const canWatch = stage.sharing && !stage.hostLost;
  const ended = status === 'ended' || status === 'cancelled';

  return (
    <section className="stage stage--cinema">
      <div className="screen screen--cinema">
        {isHost ? (
          <>
            {previewStream ? (
              <video
                ref={previewRef}
                className="cinema__video"
                muted
                autoPlay
                playsInline
                aria-label="正在共享的屏幕"
              />
            ) : (
              <div className="screen__poster">
                <div className="screen__shade" />
                <div className="screen__copy">
                  <MountainMark size={120} className="screen__mountain" />
                  <strong>{ended ? '放映已结束' : '影院模式'}</strong>
                  <span className="screen__hint">
                    在浏览器弹窗里选一个标签页，勾选「分享标签页音频」，观众就能同步看到画面。
                  </span>
                  {!ended ? (
                    <button
                      className="btn btn--primary"
                      type="button"
                      onClick={() => void startShare()}
                      disabled={phase === 'preparing' || phase === 'connecting'}
                    >
                      {phase === 'preparing'
                        ? '正在打开共享…'
                        : phase === 'connecting'
                          ? '正在连接放映服务器…'
                          : '开始共享屏幕'}
                    </button>
                  ) : null}
                  {error ? <span className="form-error">{error}</span> : null}
                </div>
              </div>
            )}

            {previewStream ? (
              <div className="cinema__badge">
                <i className="dot" />
                正在共享
              </div>
            ) : null}

            {previewStream && !stage.sharing ? (
              <div className="cinema__alert cinema__alert--sync">正在把共享状态同步到服务器…</div>
            ) : null}

            {audioShared === false ? (
              <div className="cinema__alert">
                没有共享到声音。停止后重新共享，选标签页时勾选底部的「分享标签页音频」。
              </div>
            ) : null}
          </>
        ) : (
          <>
            <video ref={videoRef} className="cinema__video" muted={muted} autoPlay playsInline />
            {!canWatch ? (
              <div className="screen__poster">
                <div className="screen__shade" />
                <div className="screen__copy">
                  <MountainMark size={120} className="screen__mountain" />
                  {ended ? (
                    <strong>放映已结束</strong>
                  ) : stage.hostLost ? (
                    <>
                      <strong>放映者掉线了</strong>
                      <span className="screen__hint">正在等放映者重新连接，画面会自动恢复。</span>
                    </>
                  ) : (
                    <>
                      <strong>等待放映者共享画面</strong>
                      <span className="screen__hint">
                        影院模式不经过 B 站播放器，放映者共享标签页后这里会自动亮起。
                      </span>
                      {status === 'scheduled' ? <Countdown target={room.startAt} /> : null}
                    </>
                  )}
                </div>
              </div>
            ) : null}

            {canWatch && connection !== 'connected' ? (
              <div className="cinema__status">
                <i className="dot" />
                {connection === 'failed'
                  ? '画面连接断开'
                  : connection === 'reconnecting'
                    ? '正在重连画面…'
                    : '正在连接放映画面…'}
              </div>
            ) : null}

            {canWatch && connection === 'failed' ? (
              <button
                className="btn btn--ghost btn--small cinema__reconnect"
                type="button"
                onClick={() => setReconnectTick((tick) => tick + 1)}
              >
                重新连接
              </button>
            ) : null}

            {canWatch && needsGesture ? (
              <button
                className="btn btn--primary cinema__play"
                type="button"
                onClick={() => {
                  const element = videoRef.current;
                  if (!element) return;
                  void element.play().then(() => setNeedsGesture(false));
                }}
              >
                <Glyph name="play" />
                浏览器拦截了自动播放，点击继续
              </button>
            ) : null}

            {canWatch ? (
              <span className="screen__live">
                <i className="dot" />
                影院
              </span>
            ) : null}
          </>
        )}
      </div>

      <div className="stage__bar">
        <div className="stage__time">
          {stage.sharing ? (
            <>
              <span>影院模式</span>
              {sharedAt ? <span>· 已共享 {formatClock(elapsed(sharedAt, now))}</span> : null}
              {stage.audio ? <span>· 含声音</span> : <span>· 无声音</span>}
            </>
          ) : (
            <span>影院模式 · 共享标签页</span>
          )}
        </div>

        <div className="stage__controls">
          {!isHost ? (
            <button
              className="icon-btn"
              type="button"
              title={muted ? '打开声音' : '静音'}
              aria-label={muted ? '打开声音' : '静音'}
              onClick={onToggleMuted}
            >
              <Glyph name={muted ? 'volume-off' : 'volume'} />
            </button>
          ) : null}
          {isHost && phase === 'live' ? (
            <button className="btn btn--ghost btn--small" type="button" onClick={() => void stopShare(true)}>
              停止共享
            </button>
          ) : null}
          {isHost ? (
            <button className="btn btn--danger btn--small" type="button" onClick={onEnd} disabled={ending}>
              {ending ? '结束中' : '结束放映'}
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function elapsed(startedAt: number, now: number): number {
  return Math.max(0, (now - startedAt) / 1000);
}
