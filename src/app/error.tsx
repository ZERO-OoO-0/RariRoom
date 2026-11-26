'use client';

import Link from 'next/link';

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="error-page">
      <p>页面出错了</p>
      <div className="error-page__actions">
        <button type="button" className="btn btn--primary" onClick={reset}>
          重试
        </button>
        <Link className="btn btn--soft" href="/">
          返回
        </Link>
      </div>
    </main>
  );
}
