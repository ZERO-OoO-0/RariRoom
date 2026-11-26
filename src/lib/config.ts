/**
 * 运行时配置。所有环境变量只在这里读一次，其他模块从这里取。
 *
 * 生产环境的硬性检查放在 `src/server/main.ts` 启动时执行。
 */

const env = process.env;

function trimmed(value: string | undefined, fallback = ''): string {
  return (value ?? fallback).trim();
}

export const config = {
  baseUrl: trimmed(env.RARIROOM_BASE_URL, 'http://127.0.0.1:3020').replace(/\/+$/, ''),
  host: trimmed(env.HOST, '127.0.0.1'),
  port: Number(env.PORT ?? 3020),
  sessionSecret: trimmed(env.SESSION_SECRET, 'dev-only-change-me'),
  devLogin: env.RARIROOM_DEV_LOGIN === '1',
  isProduction: env.NODE_ENV === 'production',
  bilibiliTimeoutMs: Number(env.RARIROOM_BILIBILI_TIMEOUT_MS ?? 8000),
  livekit: {
    /** 浏览器连接的 LiveKit 主机根，例如 wss://rariroom.raricy.com（不要带 /rtc）。 */
    url: trimmed(env.RARIROOM_LIVEKIT_URL),
    apiKey: trimmed(env.RARIROOM_LIVEKIT_API_KEY),
    apiSecret: trimmed(env.RARIROOM_LIVEKIT_API_SECRET),
  },
  oauth: {
    issuer: trimmed(env.RARIROOM_OAUTH_ISSUER, 'https://raricy.com').replace(/\/+$/, ''),
    clientId: trimmed(env.RARIROOM_OAUTH_CLIENT_ID),
    clientSecret: trimmed(env.RARIROOM_OAUTH_CLIENT_SECRET),
    redirectUri: trimmed(env.RARIROOM_OAUTH_REDIRECT_URI, 'http://127.0.0.1:3020/auth/callback'),
  },
} as const;

export function oauthConfigured(): boolean {
  return Boolean(config.oauth.clientId && config.oauth.clientSecret);
}

/** 影院模式依赖 LiveKit：地址、API Key、Secret 三者齐全才可用。 */
export function livekitConfigured(): boolean {
  return Boolean(config.livekit.url && config.livekit.apiKey && config.livekit.apiSecret);
}

/**
 * 当前站点能否走 OAuth：登记的回调必须和本站同 host。
 * 本地开发时回调登记在正式域名，走完授权会跳到正式站，所以本地隐藏 OAuth 按钮。
 */
export function oauthUsableHere(): boolean {
  if (!oauthConfigured()) return false;
  try {
    return new URL(config.oauth.redirectUri).host === new URL(config.baseUrl).host;
  } catch {
    return false;
  }
}

/** 站内绝对地址：重定向与 OAuth 回调都基于 RARIROOM_BASE_URL。 */
export function absoluteUrl(path: string): string {
  return new URL(path, config.baseUrl).toString();
}

/** Cookie 是否加 Secure：只有站点本身走 https 时才加，本地 http 调试也能登录。 */
export function secureCookies(): boolean {
  return config.baseUrl.startsWith('https://');
}

export function sessionSecretIsDefault(): boolean {
  return config.sessionSecret === 'dev-only-change-me';
}
