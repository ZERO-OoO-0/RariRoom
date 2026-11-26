'use client';

import { useState } from 'react';

import {
  formatRange,
  formatTime,
  fromShanghaiInput,
  statusLabel,
  statusTone,
  toShanghaiInput,
} from '@/lib/format';
import {
  MAX_SEAT_COLS,
  MAX_SEAT_ROWS,
  MIN_SEAT_COLS,
  MIN_SEAT_ROWS,
  type PendingRequest,
  type RoomView,
} from '@/shared/protocol';
import Avatar from './Avatar';
import Glyph from './Glyph';

export default function HostPanel({
  room,
  pending,
  onClose,
  onApprove,
  onReject,
}: {
  room: RoomView;
  pending: PendingRequest[];
  onClose: () => void;
  onApprove: (userId: string) => void;
  onReject: (userId: string) => void;
}) {
  const [title, setTitle] = useState(room.title);
  const [note, setNote] = useState(room.note);
  const [startAt, setStartAt] = useState(() => toShanghaiInput(room.startAt));
  const [endAt, setEndAt] = useState(() => toShanghaiInput(room.endAt));
  const [needsApproval, setNeedsApproval] = useState(room.needsApproval);
  const [capacity, setCapacity] = useState(room.capacity);
  const [seatRows, setSeatRows] = useState(room.seatRows);
  const [seatCols, setSeatCols] = useState(room.seatCols);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const seatTotal = seatRows * seatCols;
  const editable = room.status === 'scheduled';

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

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (!title.trim()) throw new Error('片名不能为空');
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
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败');
    } finally {
      setBusy(false);
    }
  };

  const lifecycle = async (action: 'start' | 'end' | 'cancel') => {
    if (action === 'end' && !window.confirm('结束这场放映？')) return;
    if (action === 'cancel' && !window.confirm('取消这场放映？')) return;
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
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '操作失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="host-panel" aria-label="管理">
      <div className="host-panel__head">
        <div className="host-panel__head-left">
          <strong>管理</strong>
          <span className={`badge badge--${statusTone(room.status)}`}>{statusLabel(room.status)}</span>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="收起管理" title="收起管理">
          <Glyph name="close" />
        </button>
      </div>

      <form className="host-panel__body" onSubmit={save}>
        <label className="field">
          <span>片名</span>
          <input className="input" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={60} />
        </label>
        <label className="field">
          <span>留言</span>
          <textarea className="input textarea" value={note} onChange={(event) => setNote(event.target.value)} maxLength={200} rows={2} />
        </label>

        <div className="field-grid">
          <label className="field">
            <span>开始</span>
            <input className="input" type="datetime-local" value={startAt} onChange={(event) => setStartAt(event.target.value)} disabled={!editable} />
          </label>
          <label className="field">
            <span>结束</span>
            <input className="input" type="datetime-local" value={endAt} onChange={(event) => setEndAt(event.target.value)} disabled={!editable} />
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

        <label className="switch switch--inline host-panel__switch">
          <input type="checkbox" checked={needsApproval} onChange={(event) => setNeedsApproval(event.target.checked)} />
          <span className="switch__track" />
          <span className="switch__label">审核入场</span>
        </label>

        {error ? <p className="form-error">{error}</p> : null}
        {saved ? <p className="form-note">已保存</p> : null}
        <button type="submit" className="btn btn--primary btn--wide" disabled={busy}>
          {busy ? '保存中' : '保存'}
        </button>
      </form>

      <div className="host-panel__section">
        <div className="host-panel__meta">{formatRange(room.startAt, room.endAt)}</div>
        <div className="manage__actions">
          {room.status === 'scheduled' ? (
            <>
              <button type="button" className="btn btn--primary btn--small" onClick={() => void lifecycle('start')} disabled={busy}>
                开始
              </button>
              <button type="button" className="btn btn--soft btn--small" onClick={() => void lifecycle('cancel')} disabled={busy}>
                取消
              </button>
            </>
          ) : null}
          {room.status === 'live' ? (
            <button type="button" className="btn btn--danger btn--small" onClick={() => void lifecycle('end')} disabled={busy}>
              结束
            </button>
          ) : null}
          {room.status === 'ended' || room.status === 'cancelled' ? <span className="muted">已结束</span> : null}
        </div>
      </div>

      <div className="host-panel__section host-panel__requests">
        <h3>申请</h3>
        {pending.length === 0 ? (
          <p className="muted">没有申请</p>
        ) : (
          pending.map((request) => (
            <div className="request" key={request.userId}>
              <Avatar name={request.username} src={request.avatarUrl} size={28} />
              <div className="request__info">
                <strong>{request.username}</strong>
                <span>{formatTime(request.createdAt)}</span>
              </div>
              <button type="button" className="btn btn--primary btn--tiny" onClick={() => onApprove(request.userId)}>
                同意
              </button>
              <button type="button" className="btn btn--soft btn--tiny" onClick={() => onReject(request.userId)}>
                拒绝
              </button>
            </div>
          ))
        )}
      </div>
    </aside>
  );
}
