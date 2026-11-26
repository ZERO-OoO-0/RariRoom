import Link from 'next/link';
import { redirect } from 'next/navigation';

import { LogoMark } from '@/components/Logo';
import MaskIcon from '@/components/MaskIcon';
import TopBar from '@/components/TopBar';
import { config, oauthConfigured, oauthUsableHere } from '@/lib/config';
import { safeNext } from '@/lib/oauth-state';
import { getCurrentUser } from '@/lib/session';

const ERRORS: Record<string, string> = {
  state_mismatch: '登录状态过期，请重试',
  oauth_not_configured: 'OAuth 未配置',
  oauth_wrong_host: '回调地址不匹配，请使用开发登录',
  dev_disabled: '开发登录已关闭',
  name_required: '请输入名字',
};

export const dynamic = 'force-dynamic';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const user = await getCurrentUser();
  if (user) redirect('/');
  const params = await searchParams;
  const next = safeNext(params.next ?? '/');
  const error = params.error ? (ERRORS[params.error] ?? params.error) : '';
  const oauthReady = oauthUsableHere();

  return (
    <>
      <TopBar />
      <main className="login">
        <section className="login-card">
          <LogoMark size={56} title="RariRoom" />
          <h1>登录</h1>

          {error ? <p className="login-error">{error}</p> : null}

          {oauthReady ? (
            <a className="btn btn--primary btn--wide" href={`/auth/start?next=${encodeURIComponent(next)}`}>
              <MaskIcon name="person-circle" />
              聪明山账号
            </a>
          ) : oauthConfigured() ? (
            <p className="login-note">回调登记在 {new URL(config.oauth.redirectUri).host}</p>
          ) : (
            <p className="login-note">OAuth 未配置</p>
          )}

          {config.devLogin ? (
            <form action="/auth/dev" method="post" className="login-dev">
              <input type="hidden" name="next" value={next} />
              <input className="input" name="name" placeholder="名字" maxLength={20} required />
              <button type="submit" className="btn btn--soft">
                进入
              </button>
            </form>
          ) : null}

          <Link className="login-back" href="/">
            返回大厅
          </Link>
        </section>
      </main>
      <footer className="site-footer">
        <div className="site-container site-footer__inner">
          <span>RariRoom</span>
          <Link href="/docs">使用说明</Link>
        </div>
      </footer>
    </>
  );
}
