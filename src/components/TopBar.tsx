import Link from 'next/link';

import { getCurrentUser } from '@/lib/session';
import Avatar from './Avatar';
import MaskIcon from './MaskIcon';
import ThemeToggle from './ThemeToggle';
import { LogoMark } from './Logo';

export default async function TopBar() {
  const user = await getCurrentUser();
  return (
    <header className="site-header">
      <div className="site-container site-header__inner">
        <Link href="/" className="brand" aria-label="RariRoom 首页">
          <LogoMark size={34} className="brand__mark" />
          <span className="brand__latin">RariRoom</span>
          <span className="brand__chinese">放映厅</span>
        </Link>

        <nav className="site-nav">
          <Link href="/" className="site-nav__link" aria-label="大厅">
            <MaskIcon name="house" />
            <span>大厅</span>
          </Link>
          <Link href="/rooms/new" className="site-nav__link" aria-label="发起放映">
            <MaskIcon name="add" />
            <span>发起放映</span>
          </Link>
          <Link href="/docs" className="site-nav__link" aria-label="文档">
            <MaskIcon name="book" />
            <span>文档</span>
          </Link>
        </nav>

        <div className="site-header__right">
          <ThemeToggle />
          {user ? (
            <>
              <span className="site-user" title={user.username}>
                <Avatar name={user.username} src={user.avatarUrl} size={26} />
                <span>{user.username}</span>
              </span>
              <form action="/auth/logout" method="post">
                <button type="submit" className="icon-btn" aria-label="登出" title="登出">
                  <MaskIcon name="box-arrow-right" />
                </button>
              </form>
            </>
          ) : (
            <Link className="btn btn--primary btn--small" href="/login">
              登录
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
