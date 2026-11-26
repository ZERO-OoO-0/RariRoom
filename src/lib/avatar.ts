/**
 * 主站头像地址。
 *
 * 主站的 userinfo 在有头像时返回 `${origin}/api/avatar/<sub>`，没有头像时返回 null。
 * 但主站自己的头像组件总是用 `/api/avatar/<id>`，这条路由在没有头像文件时会生成
 * identicon，永远不会 404。为了和主站显示同一张图，这里在 avatar_url 为空时也回退
 * 到 `/api/avatar/<sub>`。
 */

const DEFAULT_ORIGIN = 'https://raricy.com';
const AVATAR_ID = /^[A-Za-z0-9_-]+$/;

export function resolveAvatarUrl(
  raw: string | null | undefined,
  sub: string,
  origin: string = DEFAULT_ORIGIN,
): string | null {
  const base = origin.replace(/\/+$/, '');
  const value = raw?.trim();
  if (value) {
    if (value.startsWith('//')) return `https:${value}`;
    if (value.startsWith('/')) return `${base}${value}`;
    if (value.startsWith('http://')) return `https://${value.slice('http://'.length)}`;
    return value;
  }
  if (sub && AVATAR_ID.test(sub)) return `${base}/api/avatar/${sub}`;
  return null;
}
