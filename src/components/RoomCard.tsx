import Link from 'next/link';

import { formatDateTime, statusLabel, statusTone } from '@/lib/format';
import type { RoomListEntry } from '@/lib/rooms';
import Avatar from './Avatar';

export default function RoomCard({ room }: { room: RoomListEntry }) {
  return (
    <Link href={`/rooms/${room.id}`} className={`room-card room-card--${statusTone(room.status)}`}>
      <div className="room-card__cover">
        {room.sourceCover ? (
          <img src={room.sourceCover} alt="" loading="lazy" referrerPolicy="no-referrer" />
        ) : (
          <span className="room-card__fallback" aria-hidden="true" />
        )}
        <span className={`badge badge--${statusTone(room.status)}`}>
          {room.status === 'live' ? <i className="dot" /> : null}
          {statusLabel(room.status)}
        </span>
        {room.sourceKind === 'screen' ? <span className="room-card__mode">影院</span> : null}
      </div>
      <div className="room-card__body">
        <h3 className="room-card__title">{room.title}</h3>
        <p className="room-card__source">{room.sourceTitle}</p>
        <div className="room-card__meta">
          <span>{formatDateTime(room.startAt)}</span>
          <span className="room-card__host">
            <Avatar name={room.hostName} src={room.hostAvatarUrl} size={18} />
            {room.hostName}
          </span>
        </div>
      </div>
    </Link>
  );
}
