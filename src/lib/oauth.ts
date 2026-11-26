/**
 * raricy.com OAuth 2.0 客户端（authorization_code，scope 仅 profile）。
 *
 * 协议要点（见主站 docs/oauth.md）：
 * - 授权页是 `/oauth/authorize`；`redirect_uri` 必须与登记值逐字符一致；
 * - `/api/oauth/token` 用 HTTP Basic 鉴权；
 * - 用户资料在 `/api/oauth/userinfo`，`sub` 是稳定用户 id；
 * - 没有 refresh_token，本应用不保存 access_token，只在登录回调里换一次资料。
 */

import { config, oauthConfigured } from './config.ts';
import { resolveAvatarUrl } from './avatar.ts';

export interface OAuthProfile {
  sub: string;
  username: string;
  avatarUrl: string | null;
}

export function buildAuthorizeUrl(state: string): string {
  const url = new URL('/oauth/authorize', config.oauth.issuer);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', config.oauth.clientId);
  url.searchParams.set('redirect_uri', config.oauth.redirectUri);
  url.searchParams.set('state', state);
  url.searchParams.set('scope', 'profile');
  return url.toString();
}

async function readError(response: Response): Promise<string> {
  const text = await response.text().catch(() => '');
  try {
    const parsed = JSON.parse(text) as { error?: string; error_description?: string };
    return parsed.error_description ?? parsed.error ?? `HTTP ${response.status}`;
  } catch {
    return text.slice(0, 200) || `HTTP ${response.status}`;
  }
}

export async function exchangeCode(code: string): Promise<string> {
  if (!oauthConfigured()) throw new Error('OAuth 未配置');
  const basic = Buffer.from(`${config.oauth.clientId}:${config.oauth.clientSecret}`).toString('base64');
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: config.oauth.redirectUri,
  });
  const response = await fetch(new URL('/api/oauth/token', config.oauth.issuer), {
    method: 'POST',
    headers: {
      authorization: `Basic ${basic}`,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body,
  });
  if (!response.ok) throw new Error(`换取令牌失败：${await readError(response)}`);
  const data = (await response.json()) as { access_token?: string };
  if (!data.access_token) throw new Error('换取令牌失败：响应里没有 access_token');
  return data.access_token;
}

export async function fetchProfile(accessToken: string): Promise<OAuthProfile> {
  if (!oauthConfigured()) throw new Error('OAuth 未配置');
  const response = await fetch(new URL('/api/oauth/userinfo', config.oauth.issuer), {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw new Error(`读取用户资料失败：${await readError(response)}`);
  const data = (await response.json()) as {
    sub?: string;
    username?: string;
    avatar_url?: string | null;
  };
  if (!data.sub || !data.username) throw new Error('读取用户资料失败：缺少 sub / username');
  return {
    sub: data.sub,
    username: data.username,
    avatarUrl: resolveAvatarUrl(data.avatar_url, data.sub, config.oauth.issuer),
  };
}
