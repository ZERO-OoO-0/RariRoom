'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

import { formatDateTime, formatRange, fromShanghaiInput, statusLabel, statusTone, toShanghaiInput } from '@/lib/format';
import {
  MAX_SEAT_COLS,
  MAX_SEAT_ROWS,
  MIN_SEAT_COLS,
  MIN_SEAT_ROWS,
  type PendingRequest,
  type RoomView,
} from '@/shared/protocol';
import Avatar from './Avatar';
import { MountainMark } from './Logo';

export default function ManageForm({
  room,
  pending,
}: {
  room: RoomView;
  pending: PendingRequest[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState(room.title);
  const [note, setNote] = useState(room.note);
  const [startAt, setStartAt] = useState(() => toShanghaiInput(room.startAt));
  const [endAt, setEndAt] = useState(() => toShanghaiInput(room.endAt));
  const [needsApproval, setNeedsApproval] = useState(room.needsApproval);
  const [capacity, setCapacity] = useState(room.capacity);
  const [seatRows, setSeatRows] = useState(room.seatRows);
  const [seatCols, setSeatCols] = useState(room.seatCols);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [coverPreview, setCoverPreview] = useState(room.sourceCover);
  const [coverBusy, setCoverBusy] = useState(false);
  const seatTotal = seatRows * seatCols;

  const editable = room.status === 'scheduled';
  const pendingList = useMemo(() => pending, [pending]);

  const changeRows = (raw: number) => {
    const next = Math.min(MAX_SEAT_ROWS, Math.max(MIN_SEAT_ROWS, Math.round(raw) || room.seatRows));
    setSeatRows(next);
    setCapacity((current) => Math.min(current, next * seatCols));
  };

  const changeCols = (raw: number) => {
    const next = Math.min(MAX_SEAT_COLS, Math.max(MIN_SEAT_COLS, Math.round(raw) || room.seatCols));
    setSeatCols(next);
    setCapacity((current) => Math.min(current, seatRows * next));
  };

  useEffect(() => {
    if (!editable || !needsApproval) return;
    const timer = setInterval(() => router.refresh(), 10_000);
    return () => clearInterval(timer);
  }, [editable, needsApproval, router]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const body: Record<string, unknown> = { title, note, needsApproval, capacity };
      if (editable) {
        const start = fromShanghaiInput(startAt);
        const end = fromShanghaiInput(endAt);
        if (Number.isNaN(start) || Number.isNaN(end)) throw new Error('时间格式不正确');
        if (end <= start) throw new Error('结束时间必须晚于开始时间');
        body.startAt = new Date(start).toISOString();
        body.endAt = new Date(end).toISOString();
        body.seatRows = seatRows;
        body.seatCols = seatCols;
      }
      const response = await fetch(`/api/rooms/${room.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? '保存失败');
      setMessage('已保存');
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败');
    } finally {
      setBusy(false);
    }
  };

  const lifecycle = async (action: 'start' | 'end' | 'cancel') => {
    if (action === 'end' && !window.confirm('结束这场放映？所有人都会停止观看。')) return;
    if (action === 'cancel' && !window.confirm('取消这场还没开始的放映？')) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/rooms/${room.id}/lifecycle`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? '操作失败');
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '操作失败');
    } finally {
      setBusy(false);
    }
  };

  const decide = async (userId: string, decision: 'approve' | 'reject') => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/rooms/${room.id}/requests/${encodeURIComponent(userId)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? '操作失败');
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '操作失败');
    } finally {
      setBusy(false);
    }
  };

  const uploadCover = async (file: File | null) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('封面不能超过 10MB');
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('封面只支持 JPG、PNG 或 WebP');
      return;
    }
    setCoverBusy(true);
    setError('');
    setMessage('');
    try {
      const body = new FormData();
      body.append('cover', file);
      const response = await fetch(`/api/rooms/${room.id}/cover`, { method: 'POST', body });
      const payload = (await response.json()) as { cover?: string; error?: string };
      if (!response.ok || !payload.cover) throw new Error(payload.error ?? '封面上传失败');
      setCoverPreview(payload.cover);
      setMessage('封面已更新');
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '封面上传失败');
    } finally {
      setCoverBusy(false);
    }
  };

  const removeCover = async () => {
    if (!window.confirm('删除上传的封面？删除后会显示默认封面。')) return;
    setCoverBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/rooms/${room.id}/cover`, { method: 'DELETE' });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? '删除失败');
      setCoverPreview('');
      setMessage('封面已删除');
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '删除失败');
    } finally {
      setCoverBusy(false);
    }
  };

  return (
    <main className="site-container page manage">
      <div className="manage__head">
        <div>
          <h1>{room.title}</h1>
          <p className="manage__sub">
            <span className={`badge badge--${statusTone(room.status)}`}>{statusLabel(room.status)}</span>
            {formatRange(room.startAt, room.endAt)}
          </p>
        </div>
        <div className="manage__head-actions">
          <Link className="btn btn--soft btn--small" href={`/rooms/${room.id}`}>
            放映厅
          </Link>
        </div>
      </div>

      {error ? <p className="form-error">{error}</p> : null}
      {message ? <p className="form-note">{message}</p> : null}

      <div className="manage__grid">
        <form className="panel" onSubmit={save}>
          <h2>信息</h2>
          <label className="field">
            <span>片名</span>
            <input className="input" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={60} />
          </label>
          <label className="field">
            <span>留言</span>
            <textarea
              className="input textarea"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={200}
              rows={3}
            />
          </label>
          <div className="field-grid">
            <label className="field">
              <span>开始</span>
              <input
                className="input"
                type="datetime-local"
                value={startAt}
                onChange={(event) => setStartAt(event.target.value)}
                disabled={!editable}
              />
            </label>
            <label className="field">
              <span>结束</span>
              <input
                className="input"
                type="datetime-local"
                value={endAt}
                onChange={(event) => setEndAt(event.target.value)}
                disabled={!editable}
              />
            </label>
          </div>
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
                disabled={!editable}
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
                disabled={!editable}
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
          <div className="field">
            <span>入场审核</span>
            <label className="switch switch--inline">
              <input
                type="checkbox"
                checked={needsApproval}
                onChange={(event) => setNeedsApproval(event.target.checked)}
              />
              <span className="switch__track" />
              <span className="switch__label">{needsApproval ? '需要同意' : '自由入场'}</span>
            </label>
          </div>
          <button type="submit" className="btn btn--primary" disabled={busy}>
            保存
          </button>
        </form>

        <div className="manage__side">
          <section className="panel">
            <h2>封面</h2>
            <div className="manage-cover">
              <div className="manage-cover__preview">
                {coverPreview ? (
                  <img src={coverPreview} alt="" referrerPolicy="no-referrer" />
                ) : (
                  <MountainMark size={44} className="manage-cover__mark" />
                )}
              </div>
              <div className="manage-cover__actions">
                <label className="btn btn--soft btn--small">
                  {coverBusy ? '处理中' : coverPreview ? '更换封面' : '上传封面'}
                  <input
                    className="cover-picker__input"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={coverBusy}
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;
                      event.target.value = '';
                      void uploadCover(file);
                    }}
                  />
                </label>
                {coverPreview.startsWith('/api/covers/') ? (
                  <button type="button" className="btn btn--ghost btn--small" onClick={() => void removeCover()} disabled={coverBusy}>
                    删除
                  </button>
                ) : null}
              </div>
            </div>
            <p className="host-panel__meta">16:9 最佳，10MB 以内；会压缩成 WebP 保存。</p>
          </section>

          <section className="panel">
            <h2>操作</h2>
            <div className="manage__actions">
              {room.status === 'scheduled' ? (
                <>
                  <button type="button" className="btn btn--primary" onClick={() => void lifecycle('start')} disabled={busy}>
                    开始
                  </button>
                  <button type="button" className="btn btn--soft" onClick={() => void lifecycle('cancel')} disabled={busy}>
                    取消
                  </button>
                </>
              ) : null}
              {room.status === 'live' ? (
                <button type="button" className="btn btn--danger" onClick={() => void lifecycle('end')} disabled={busy}>
                  结束
                </button>
              ) : null}
              {room.status === 'ended' || room.status === 'cancelled' ? (
                <p className="muted">已结束</p>
              ) : null}
            </div>
          </section>

          <section className="panel">
            <h2>
              申请
              {pendingList.length > 0 ? <span className="panel__count">{pendingList.length}</span> : null}
            </h2>
            {pendingList.length === 0 ? (
              <p className="muted">没有申请</p>
            ) : (
              <div className="request-list">
                {pendingList.map((request) => (
                  <div className="request" key={request.userId}>
                    <Avatar name={request.username} src={request.avatarUrl} size={30} />
                    <div className="request__info">
                      <strong>{request.username}</strong>
                      <span>{formatDateTime(request.createdAt)} 申请</span>
                    </div>
                    <div className="request__actions">
                      <button
                        type="button"
                        className="btn btn--primary btn--tiny"
                        onClick={() => void decide(request.userId, 'approve')}
                        disabled={busy}
                      >
                        同意
                      </button>
                      <button
                        type="button"
                        className="btn btn--soft btn--tiny"
                        onClick={() => void decide(request.userId, 'reject')}
                        disabled={busy}
                      >
                        拒绝
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
