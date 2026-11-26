import Link from 'next/link';

import { pageWindow } from '@/lib/pagination';

interface PagerProps {
  page: number;
  pages: number;
  href: (page: number) => string;
  /** 跳页表单要保留的筛选条件。 */
  query: { q?: string; from?: string; to?: string };
}

/** 往期放映的分页：首尾 + 当前页附近页码、省略号、页码跳转。 */
export default function Pager({ page, pages, href, query }: PagerProps) {
  if (pages <= 1) return null;

  return (
    <nav className="pagination" aria-label="分页">
      {page > 1 ? (
        <Link href={href(page - 1)} className="page-link" aria-label="上一页">
          ‹
        </Link>
      ) : null}

      {pageWindow(page, pages).map((value, index) =>
        value === null ? (
          <span key={`gap-${index}`} className="page-ellipsis" aria-hidden="true">
            …
          </span>
        ) : (
          <Link
            key={value}
            href={href(value)}
            className={`numeric page-link${value === page ? ' active' : ''}`}
            aria-current={value === page ? 'page' : undefined}
          >
            {value}
          </Link>
        ),
      )}

      {page < pages ? (
        <Link href={href(page + 1)} className="page-link" aria-label="下一页">
          ›
        </Link>
      ) : null}

      <form className="page-jump" action="/archive" method="get">
        {query.q ? <input type="hidden" name="q" value={query.q} /> : null}
        {query.from ? <input type="hidden" name="from" value={query.from} /> : null}
        {query.to ? <input type="hidden" name="to" value={query.to} /> : null}
        <input
          className="page-input"
          type="number"
          name="page"
          min={1}
          max={pages}
          placeholder={String(page)}
          aria-label="跳转到页码"
        />
        <button className="page-link page-btn" type="submit">
          跳转
        </button>
      </form>
    </nav>
  );
}
