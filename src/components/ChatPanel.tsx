'use client';

import { useEffect, useRef, useState } from 'react';

import { formatTime } from '@/lib/format';
import { MAX_MESSAGE_LENGTH, type ChatMessage, type MemberInfo, type PendingRequest, type RoomStatus } from '@/shared/protocol';
import Avatar from './Avatar';
import Glyph from './Glyph';
import MaskIcon from './MaskIcon';

type Tab = 'chat' | 'members';

export default function ChatPanel({
  roomStatus,
  messages,
  members,
  meId,
  isHost,
  canChat,
  muted,
  pendingRequests,
  open,
  fixed,
  onClose,
  onSend,
  onDelete,
  onMute,
  onApprove,
  onReject,
}: {
  roomStatus: RoomStatus;
  messages: ChatMessage[];
  members: MemberInfo[];
  meId: string;
  isHost: boolean;
  canChat: boolean;
  muted: boolean;
  pendingRequests: PendingRequest[];
  open: boolean;
  fixed?: boolean;
  onClose: () => void;
  onSend: (text: string) => void;
  onDelete: (messageId: string) => void;
  onMute: (userId: string, muted: boolean) => void;
  onApprove: (userId: string) => void;
  onReject: (userId: string) => void;
}) {
  const [tab, setTab] = useState<Tab>('chat');
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const holdScrollRef = useRef(true);

  useEffect(() => {
    const list = listRef.current;
    if (!list || tab !== 'chat') return;
    if (holdScrollRef.current) list.scrollTop = list.scrollHeight;
  }, [messages, tab]);

  const send = () => {
    const text = draft.trim();
    if (!text) return;
    onSend(text.slice(0, MAX_MESSAGE_LENGTH));
    setDraft('');
    holdScrollRef.current = true;
  };

  const pendingCount = pendingRequests.length;

  return (
    <aside className={`chat ${open ? 'chat--open' : ''}`} aria-label="聊天与成员">
      <div className="chat__head">
        <div className="chat__tabs">
          <button type="button" className={tab === 'chat' ? 'chat__tab is-active' : 'chat__tab'} onClick={() => setTab('chat')}>
            聊天
            <span className="chat__count">{messages.length}</span>
          </button>
          <button
            type="button"
            className={tab === 'members' ? 'chat__tab is-active' : 'chat__tab'}
            onClick={() => setTab('members')}
          >
            成员
            <span className="chat__count">{members.filter((member) => member.online).length}</span>
          </button>
          {isHost && pendingCount > 0 ? (
            <button
              type="button"
              className={tab === 'members' ? 'chat__tab is-active chat__tab--alert' : 'chat__tab chat__tab--alert'}
              onClick={() => setTab('members')}
            >
              申请
              <span className="chat__count">{pendingCount}</span>
            </button>
          ) : null}
        </div>
        {fixed ? null : (
          <button type="button" className="icon-btn" onClick={onClose} aria-label="收起聊天" title="收起聊天">
            <Glyph name="close" size={15} />
          </button>
        )}
      </div>

      {tab === 'chat' ? (
        <>
          <div
            className="chat__list"
            ref={listRef}
            onScroll={(event) => {
              const element = event.currentTarget;
              holdScrollRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
            }}
          >
            {messages.length === 0 ? (
              <p className="chat__empty">还没有消息</p>
            ) : (
              messages.map((message) => (
                <div className="chat__msg" key={message.id}>
                  <Avatar name={message.username} src={message.avatarUrl} size={26} />
                  <div className="chat__msg-body">
                    <div className="chat__msg-head">
                      <span className="chat__name">{message.username}</span>
                      <span className="chat__time">{formatTime(message.createdAt)}</span>
                      {isHost && message.userId !== meId ? (
                        <button
                          type="button"
                          className="icon-btn icon-btn--tiny chat__delete"
                          title="删除"
                          aria-label="删除消息"
                          onClick={() => onDelete(message.id)}
                        >
                          <MaskIcon name="trash-fill" />
                        </button>
                      ) : null}
                    </div>
                    <p className="chat__text">{message.text}</p>
                  </div>
                </div>
              ))
            )}
          </div>

          {muted ? (
            <p className="chat__notice">已被禁言</p>
          ) : roomStatus === 'ended' || roomStatus === 'cancelled' ? (
            <p className="chat__notice">已结束，只读</p>
          ) : null}

          <div className="chat__compose">
            <input
              className="input"
              value={draft}
              maxLength={MAX_MESSAGE_LENGTH}
              placeholder={canChat ? '说点什么' : '不可发言'}
              disabled={!canChat}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  send();
                }
              }}
            />
            <button type="button" className="icon-btn icon-btn--brand" onClick={send} disabled={!canChat || !draft.trim()} aria-label="发送">
              <Glyph name="send" />
            </button>
          </div>
        </>
      ) : (
        <div className="chat__members">
          {isHost && pendingCount > 0 ? (
            <div className="request-list">
              {pendingRequests.map((request) => (
                <div className="request" key={request.userId}>
                  <Avatar name={request.username} src={request.avatarUrl} size={26} />
                  <span className="request__name">{request.username}</span>
                  <button type="button" className="btn btn--primary btn--tiny" onClick={() => onApprove(request.userId)}>
                    同意
                  </button>
                  <button type="button" className="btn btn--soft btn--tiny" onClick={() => onReject(request.userId)}>
                    拒绝
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          <div className="member-list">
            {members.map((member) => (
              <div className="member" key={member.userId}>
                <span className={`member__dot ${member.online ? 'is-online' : ''}`} />
                <Avatar name={member.username} src={member.avatarUrl} size={24} />
                <span className="member__name">
                  {member.username}
                  {member.isHost ? <em>放映员</em> : null}
                  {member.muted ? <em>禁言</em> : null}
                </span>
                {isHost && !member.isHost ? (
                  <button
                    type="button"
                    className="link-btn member__action"
                    onClick={() => onMute(member.userId, !member.muted)}
                  >
                    {member.muted ? '解除' : '禁言'}
                  </button>
                ) : null}
              </div>
            ))}
          </div>
          {members.length === 0 ? <p className="chat__empty">没有人</p> : null}
        </div>
      )}
    </aside>
  );
}
