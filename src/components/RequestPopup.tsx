'use client';

import type { PendingRequest } from '@/shared/protocol';
import Avatar from './Avatar';
import Glyph from './Glyph';

export default function RequestPopup({
  request,
  extra,
  busy,
  onApprove,
  onReject,
  onDismiss,
}: {
  request: PendingRequest;
  extra: number;
  busy: boolean;
  onApprove: () => void;
  onReject: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="request-modal" role="dialog" aria-modal="true" aria-label="入场申请">
      <div className="request-modal__card">
        <button type="button" className="icon-btn request-modal__close" onClick={onDismiss} aria-label="稍后处理" title="稍后处理">
          <Glyph name="close" />
        </button>
        <Avatar name={request.username} src={request.avatarUrl} size={56} />
        <strong>{request.username}</strong>
        <p>申请加入放映</p>
        {extra > 0 ? <span className="request-modal__extra">还有 {extra} 个申请</span> : null}
        <div className="request-modal__actions">
          <button type="button" className="btn btn--soft" onClick={onDismiss}>
            稍后
          </button>
          <button type="button" className="btn btn--danger" onClick={onReject} disabled={busy}>
            拒绝
          </button>
          <button type="button" className="btn btn--primary" onClick={onApprove} disabled={busy}>
            同意
          </button>
        </div>
      </div>
    </div>
  );
}
