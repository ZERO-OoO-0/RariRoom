import Link from 'next/link';

import Pager from '@/components/Pager';
import TopBar from '@/components/TopBar';
import { formatDate, formatTime, sourceLabel } from '@/lib/format';
import { endedRoomPage } from '@/lib/rooms';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: '往期放映',
  description: 'RariRoom 已经结束的放映记录。',
};

interface ArchiveSearchParams {
  q?: string;
  from?: string;
  to?: string;
  page?: string;
}

/** 把 yyyy-mm-dd 按上海时区解释成当天的起止毫秒；格式不对就忽略。 */
function parseDay(value: string | undefined, endOfDay: boolean): number | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const ms = Date.parse(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}+08:00`);
  return Number.isFinite(ms) ? ms : undefined;
}

export default async function ArchivePage({
  searchParams,
}: {
  searchParams: Promise<ArchiveSearchParams>;
}) {
  const params = await searchParams;
  const q = (params.q ?? '').trim().slice(0, 60);
  const from = parseDay(params.from, false);
  const to = parseDay(params.to, true);
  const requested = Number.parseInt(params.page ?? '1', 10);
  const result = await endedRoomPage({
    q,
    from,
    to,
    page: Number.isFinite(requested) ? requested : 1,
    pageSize: 10,
  });

  const filters = {
    ...(q ? { q } : {}),
    ...(params.from ? { from: params.from } : {}),
    ...(params.to ? { to: params.to } : {}),
  };
  const hrefFor = (target: number): string => {
    const search = new URLSearchParams(filters);
    if (target > 1) search.set('page', String(target));
    const query = search.toString();
    return query ? `/archive?${query}` : '/archive';
  };
  const hasFilters = Boolean(q || params.from || params.to);

  return (
    <>
      <TopBar />
      <main className="site-container archive">
        <header className="archive__head">
          <div>
            <p className="eyebrow">RariRoom · by ZERO</p>
            <h1>往期放映</h1>
            <p className="archive__lead">已经散场的放映都在这里，按开始时间倒序排列。</p>
          </div>
          <Link className="btn btn--soft" href="/">
            返回大厅
          </Link>
        </header>

        <form className="archive__filters" action="/archive" method="get">
          <label className="archive__field archive__field--search">
            <span>片名</span>
            <input className="input" name="q" defaultValue={q} placeholder="搜索片名" />
          </label>
          <label className="archive__field">
            <span>从</span>
            <input className="input" type="date" name="from" defaultValue={params.from ?? ''} />
          </label>
          <label className="archive__field">
            <span>到</span>
            <input className="input" type="date" name="to" defaultValue={params.to ?? ''} />
          </label>
          <div className="archive__actions">
            <button className="btn btn--primary" type="submit">
              搜索
            </button>
            {hasFilters ? (
              <Link className="btn btn--ghost" href="/archive">
                清除
              </Link>
            ) : null}
          </div>
        </form>

        <div className="archive__summary">
          <span>共 {result.total} 场</span>
          {result.total > 0 ? (
            <span>
              第 {result.page} / {result.pages} 页
            </span>
          ) : null}
        </div>

        {result.entries.length === 0 ? (
          <div className="archive__empty">
            <p>{hasFilters ? '没有符合条件的放映。' : '还没有往期放映。'}</p>
            <Link className="btn btn--soft" href="/">
              回大厅看看
            </Link>
          </div>
        ) : (
          <ol className="archive__list">
            {result.entries.map((room) => (
              <li key={room.id}>
                <Link className="archive-item" href={`/rooms/${room.id}`}>
                  <time className="archive-item__date" dateTime={new Date(room.startAt).toISOString()}>
                    <strong>{formatDate(room.startAt)}</strong>
                    <span>{formatTime(room.startAt)}</span>
                  </time>
                  <div className="archive-item__main">
                    <h2>{room.title}</h2>
                    <p>
                      {room.sourceTitle || '未填写片源'} · 放映员 {room.hostName}
                    </p>
                  </div>
                  <span className="archive-item__mode">{sourceLabel(room.sourceKind)}</span>
                </Link>
              </li>
            ))}
          </ol>
        )}

        <Pager
          page={result.page}
          pages={result.pages}
          href={hrefFor}
          query={{
            ...(q ? { q } : {}),
            ...(params.from ? { from: params.from } : {}),
            ...(params.to ? { to: params.to } : {}),
          }}
        />
      </main>

      <footer className="site-footer">
        <div className="site-container site-footer__inner">
          <span>RariRoom</span>
          <span className="site-footer__links">
            <Link href="/">大厅</Link>
            <Link href="/docs">使用说明</Link>
          </span>
        </div>
      </footer>
    </>
  );
}
