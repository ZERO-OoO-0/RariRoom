import Link from 'next/link';

import Countdown from '@/components/Countdown';
import { LogoMark } from '@/components/Logo';
import RoomCard from '@/components/RoomCard';
import TopBar from '@/components/TopBar';
import { formatDateTime, statusLabel, statusTone } from '@/lib/format';
import { endedRoomCount, roomListEntries } from '@/lib/rooms';
import { getCurrentUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [user, entries, endedCount] = await Promise.all([
    getCurrentUser(),
    roomListEntries(),
    endedRoomCount(),
  ]);
  const canCreate = Boolean(user);
  const live = entries.filter((room) => room.status === 'live');
  const upcoming = entries.filter((room) => room.status === 'scheduled');
  const featured = live[0] ?? upcoming[0] ?? null;

  return (
    <>
      <TopBar />
      <main className="site-container home">
        <section className="home-hero">
          <div className="home-hero__copy">
            <p className="eyebrow">RariRoom · by ZERO</p>
            <h1>放映厅</h1>
            <p className="home-hero__tagline">一起看同一块屏幕</p>
            <div className="home-hero__actions">
              {canCreate ? (
                <Link className="btn btn--primary" href="/rooms/new">
                  发起放映
                </Link>
              ) : !user ? (
                <Link className="btn btn--primary" href="/login?next=/rooms/new">
                  发起放映
                </Link>
              ) : null}
              {live[0] ? (
                <Link className="btn btn--soft" href={`/rooms/${live[0].id}`}>
                  正在放映
                </Link>
              ) : upcoming.length > 0 ? (
                <Link className="btn btn--soft" href="#schedule">
                  查看排片
                </Link>
              ) : null}
            </div>
          </div>

          <div className="home-hero__visual">
            {featured ? (
              <Link className="home-feature" href={`/rooms/${featured.id}`}>
                <div className="home-feature__cover">
                  {featured.sourceCover ? (
                    <img src={featured.sourceCover} alt="" referrerPolicy="no-referrer" />
                  ) : null}
                  <span className={`badge badge--${statusTone(featured.status)}`}>
                    {featured.status === 'live' ? <i className="dot" /> : null}
                    {statusLabel(featured.status)}
                  </span>
                </div>
                <div className="home-feature__body">
                  <h2>{featured.title}</h2>
                  <p>{featured.sourceTitle}</p>
                  <span>{formatDateTime(featured.startAt)}</span>
                  {featured.status === 'scheduled' ? <Countdown target={featured.startAt} /> : null}
                </div>
              </Link>
            ) : (
              <div className="home-feature home-feature--empty">
                <LogoMark size={196} title="RariRoom" />
                <p>还没有放映</p>
              </div>
            )}
          </div>
        </section>

        {live.length > 0 ? (
          <section className="section">
            <div className="section__head">
              <h2>正在放映</h2>
            </div>
            <div className="room-grid">
              {live.map((room) => (
                <RoomCard key={room.id} room={room} />
              ))}
            </div>
          </section>
        ) : null}

        {upcoming.length > 0 ? (
          <section className="section" id="schedule">
            <div className="section__head">
              <h2>即将开始</h2>
              {canCreate ? (
                <Link className="section__action" href="/rooms/new">
                  发起放映
                </Link>
              ) : null}
            </div>
            <div className="room-grid">
              {upcoming.map((room) => (
                <RoomCard key={room.id} room={room} />
              ))}
            </div>
          </section>
        ) : null}

        {endedCount > 0 ? (
          <section className="section">
            <Link className="archive-entry" href="/archive">
              <div>
                <h2>往期放映</h2>
                <p>{endedCount} 场已经散场的放映，收在档案里。</p>
              </div>
              <span className="archive-entry__action">查看往期 →</span>
            </Link>
          </section>
        ) : null}
      </main>

      <footer className="site-footer">
        <div className="site-container site-footer__inner">
          <span>RariRoom</span>
          <span className="site-footer__links">
            <Link href="/docs">使用说明</Link>
            <Link href="/archive">往期放映</Link>
          </span>
        </div>
      </footer>
    </>
  );
}
