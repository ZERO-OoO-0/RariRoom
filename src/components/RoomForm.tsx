'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { formatClock } from '@/shared/protocol';
import {
  DEFAULT_SEAT_COLS,
  DEFAULT_SEAT_ROWS,
  MAX_SEAT_COLS,
  MAX_SEAT_ROWS,
  MIN_SEAT_COLS,
  MIN_SEAT_ROWS,
} from '@/shared/protocol';
import { formatDateTime, fromShanghaiInput, toShanghaiInput } from '@/lib/format';
import { MountainMark } from './Logo';

interface ProbeResult {
  kind: 'video' | 'live';
  id: string;
  page: number;
  title: string;
  cover: string;
  owner: string;
  durationSec: number | null;
  liveStatus: number | null;
}

export default function RoomForm({
  defaultStart,
  defaultEnd,
  cinemaReady,
}: {
  defaultStart: number;
  defaultEnd: number;
  cinemaReady: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<'bilibili' | 'cinema'>('bilibili');
  const [source, setSource] = useState('');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [startAt, setStartAt] = useState('');
  const [endAt, setEndAt] = useState('');
  const [needsApproval, setNeedsApproval] = useState(false);
  const [capacity, setCapacity] = useState(DEFAULT_SEAT_ROWS * DEFAULT_SEAT_COLS);
  const [seatRows, setSeatRows] = useState(DEFAULT_SEAT_ROWS);
  const [seatCols, setSeatCols] = useState(DEFAULT_SEAT_COLS);
  const [probe, setProbe] = useState<ProbeResult | null>(null);
  const [probing, setProbing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState('');
  const [createdId, setCreatedId] = useState('');
  const coverUrlRef = useRef('');
  const seatTotal = seatRows * seatCols;

  useEffect(() => {
    return () => {
      if (coverUrlRef.current) URL.revokeObjectURL(coverUrlRef.current);
    };
  }, []);

  const chooseCover = (file: File | null) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('封面不能超过 10MB');
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('封面只支持 JPG、PNG 或 WebP');
      return;
    }
    setError('');
    setCoverFile(file);
    if (coverUrlRef.current) URL.revokeObjectURL(coverUrlRef.current);
    coverUrlRef.current = URL.createObjectURL(file);
    setCoverPreview(coverUrlRef.current);
  };

  const clearCover = () => {
    setCoverFile(null);
    if (coverUrlRef.current) URL.revokeObjectURL(coverUrlRef.current);
    coverUrlRef.current = '';
    setCoverPreview('');
  };

  const uploadCover = async (roomId: string, file: File): Promise<string> => {
    const body = new FormData();
    body.append('cover', file);
    const response = await fetch(`/api/rooms/${roomId}/cover`, { method: 'POST', body });
    const payload = (await response.json().catch(() => ({}))) as { cover?: string; error?: string };
    if (!response.ok || !payload.cover) throw new Error(payload.error ?? '封面上传失败');
    return payload.cover;
  };

  const changeRows = (raw: number) => {
    const next = Math.min(MAX_SEAT_ROWS, Math.max(MIN_SEAT_ROWS, Math.round(raw) || DEFAULT_SEAT_ROWS));
    setSeatRows(next);
    setCapacity((current) => Math.min(current, next * seatCols));
  };

  const changeCols = (raw: number) => {
    const next = Math.min(MAX_SEAT_COLS, Math.max(MIN_SEAT_COLS, Math.round(raw) || DEFAULT_SEAT_COLS));
    setSeatCols(next);
    setCapacity((current) => Math.min(current, seatRows * next));
  };

  useEffect(() => {
    setStartAt(toShanghaiInput(defaultStart));
    setEndAt(toShanghaiInput(defaultEnd));
  }, [defaultStart, defaultEnd]);

  const runProbe = async (): Promise<ProbeResult | null> => {
    if (!source.trim()) {
      setError('请填写 B 站地址');
      return null;
    }
    setProbing(true);
    setError('');
    try {
      const response = await fetch('/api/bilibili/probe', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ input: source }),
      });
      const payload = (await response.json()) as ProbeResult & { error?: string };
      if (!response.ok) throw new Error(payload.error ?? '读取失败');
      setProbe(payload);
      setTitle((current) => (current.trim() ? current : payload.title.slice(0, 60)));
      return payload;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '读取失败');
      return null;
    } finally {
      setProbing(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      if (!title.trim()) throw new Error('请填写片名');
      if (!startAt || !endAt) throw new Error('请选择时间');
      if (mode === 'bilibili' && !source.trim()) throw new Error('请填写 B 站地址');
      const start = fromShanghaiInput(startAt);
      const end = fromShanghaiInput(endAt);
      if (Number.isNaN(start) || Number.isNaN(end)) throw new Error('时间格式不正确');
      if (end <= start) throw new Error('结束时间必须晚于开始时间');

      const response = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          title,
          note,
          mode,
          source: mode === 'bilibili' ? source : '',
          startAt: new Date(start).toISOString(),
          endAt: new Date(end).toISOString(),
          needsApproval,
          capacity,
          seatRows,
          seatCols,
        }),
      });
      const payload = (await response.json()) as { id?: string; error?: string };
      if (!response.ok || !payload.id) throw new Error(payload.error ?? '创建失败');
      if (coverFile) {
        try {
          await uploadCover(payload.id, coverFile);
        } catch (cause) {
          setCreatedId(payload.id);
          setError(`放映厅已创建，但封面上传失败：${cause instanceof Error ? cause.message : '请稍后在管理页重试'}`);
          setSubmitting(false);
          return;
        }
      }
      router.push(`/rooms/${payload.id}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '创建失败');
      setSubmitting(false);
    }
  };

  return (
    <form className="create-form" onSubmit={submit}>
      <div className="create-form__main">
        <section className="panel">
          <h2>放映方式</h2>
          <div className="mode-switch" role="tablist" aria-label="放映方式">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'bilibili'}
              className={`mode-switch__item ${mode === 'bilibili' ? 'is-active' : ''}`}
              onClick={() => {
                setMode('bilibili');
                setProbe(null);
              }}
            >
              B 站片源
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'cinema'}
              className={`mode-switch__item ${mode === 'cinema' ? 'is-active' : ''}`}
              onClick={() => {
                setMode('cinema');
                setProbe(null);
              }}
            >
              影院模式
            </button>
          </div>

          {mode === 'bilibili' ? (
            <>
              <div className="source-row">
                <input
                  className="input"
                  value={source}
                  onChange={(event) => setSource(event.target.value)}
                  placeholder="B 站地址"
                  spellCheck={false}
                />
                <button type="button" className="btn btn--soft" onClick={() => void runProbe()} disabled={probing}>
                  {probing ? '读取中' : '读取'}
                </button>
              </div>
              {probe ? (
                <div className="probe">
                  <div className="probe__cover">
                    {probe.cover ? <img src={probe.cover} alt="" referrerPolicy="no-referrer" /> : null}
                  </div>
                  <div className="probe__info">
                    <strong>{probe.title}</strong>
                    <span>
                      {probe.kind === 'live' ? '直播' : '点播'}
                      {probe.owner ? ` · ${probe.owner}` : ''}
                      {probe.durationSec ? ` · ${formatClock(probe.durationSec)}` : ''}
                    </span>
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <div className="cinema-hint">
              <p>
                放映者用 Chrome 或 Edge 共享一个浏览器标签页，画面和声音会通过 LiveKit 实时传给观众。
                番剧、PGC、港澳台内容都能放，画质取决于你的上行带宽。
              </p>
              <ul>
                <li>共享时选择「标签页」，并勾选底部的「分享标签页音频」。</li>
                <li>建议 1080p、稳定 3 Mbps 上行；家宽不够就降到 720p。</li>
                <li>观众不能暂停或跳转，画面完全由放映者控制。</li>
              </ul>
              {!cinemaReady ? (
                <p className="form-error">LiveKit 还没有配置，这个房间创建后暂时无法共享画面。</p>
              ) : null}
            </div>
          )}
        </section>

        <section className="panel">
          <h2>封面</h2>
          <div className="cover-picker">
            <div className="cover-picker__preview">
              {coverPreview || probe?.cover ? (
                <img src={coverPreview || probe?.cover} alt="" referrerPolicy="no-referrer" />
              ) : (
                <MountainMark size={54} className="cover-picker__mark" />
              )}
            </div>
            <div className="cover-picker__body">
              <div className="cover-picker__actions">
                <label className="btn btn--soft btn--small">
                  {coverFile ? '重新选择' : '选择图片'}
                  <input
                    className="cover-picker__input"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(event) => {
                      chooseCover(event.target.files?.[0] ?? null);
                      event.target.value = '';
                    }}
                  />
                </label>
                {coverFile ? (
                  <button type="button" className="btn btn--ghost btn--small" onClick={clearCover}>
                    移除
                  </button>
                ) : null}
              </div>
              <p>16:9 最佳，10MB 以内；不选则使用片源自带封面或默认封面。</p>
            </div>
          </div>
        </section>

        <section className="panel">
          <h2>信息</h2>
          <label className="field">
            <span>片名</span>
            <input
              className="input"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={60}
              placeholder={mode === 'cinema' ? '例如：MyGO!!!!! 第三季 第 1 话' : '片名'}
            />
          </label>
          <div className="field-grid">
            <label className="field">
              <span>开始</span>
              <input className="input" type="datetime-local" value={startAt} onChange={(event) => setStartAt(event.target.value)} />
            </label>
            <label className="field">
              <span>结束</span>
              <input className="input" type="datetime-local" value={endAt} onChange={(event) => setEndAt(event.target.value)} />
            </label>
          </div>
          <label className="field">
            <span>留言</span>
            <textarea
              className="input textarea"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={200}
              rows={2}
              placeholder="可选"
            />
          </label>
        </section>

        <section className="panel">
          <h2>座位</h2>
          <div className="field-grid field-grid--three">
            <label className="field">
              <span>排数</span>
              <input
                className="input input--number"
                type="number"
                min={MIN_SEAT_ROWS}
                max={MAX_SEAT_ROWS}
                value={seatRows}
                onChange={(event) => changeRows(Number(event.target.value))}
              />
            </label>
            <label className="field">
              <span>列数</span>
              <input
                className="input input--number"
                type="number"
                min={MIN_SEAT_COLS}
                max={MAX_SEAT_COLS}
                value={seatCols}
                onChange={(event) => changeCols(Number(event.target.value))}
              />
            </label>
            <label className="field">
              <span>人数上限</span>
              <input
                className="input input--number"
                type="number"
                min={1}
                max={seatTotal}
                value={capacity}
                onChange={(event) => setCapacity(Number(event.target.value))}
              />
            </label>
          </div>
          <div className="panel__row panel__row--switch">
            <strong>审核入场</strong>
            <label className="switch">
              <input
                type="checkbox"
                checked={needsApproval}
                onChange={(event) => setNeedsApproval(event.target.checked)}
                aria-label="审核入场"
              />
              <span className="switch__track" />
            </label>
          </div>
        </section>

        {error ? <p className="form-error">{error}</p> : null}
        {createdId ? (
          <div className="create-created">
            <p>放映厅已经创建好了，可以直接进入，之后再换封面。</p>
            <Link className="btn btn--primary btn--wide" href={`/rooms/${createdId}`}>
              进入放映厅
            </Link>
          </div>
        ) : (
          <button type="submit" className="btn btn--primary btn--wide" disabled={submitting}>
            {submitting ? '创建中' : '创建'}
          </button>
        )}
      </div>

      <aside className="create-preview">
        <div className="create-preview__cover">
          {coverPreview || probe?.cover ? (
            <img src={coverPreview || probe?.cover} alt="" referrerPolicy="no-referrer" />
          ) : (
            <MountainMark size={64} className="create-preview__mark" />
          )}
        </div>
        <strong>{title || probe?.title || '未命名'}</strong>
        {mode === 'cinema' ? <span>影院模式 · 共享屏幕</span> : null}
        <span>{startAt ? formatDateTime(fromShanghaiInput(startAt)) : ''}</span>
        <span>{seatRows}×{seatCols} · {capacity} 人</span>
        {needsApproval ? <span>审核入场</span> : null}
      </aside>
    </form>
  );
}
