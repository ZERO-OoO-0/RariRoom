/**
 * 放映权限。
 *
 * v3 起，所有通过聪明山登录的用户都可以发起任意类型的放映：
 * B 站片源与影院模式都不再限制白名单。
 *
 * 唯一的全局限制是：同一时间只允许一场影院模式处于放映中，
 * 这条限制在 `src/server/hub.ts` 开播时检查，不在这里。
 */

export function canCreateRoom(user: { username?: string | null } | null | undefined): boolean {
  return Boolean(user);
}

/** 影院模式同样对所有登录用户开放。 */
export function canCreateCinema(user: { username?: string | null } | null | undefined): boolean {
  return Boolean(user);
}
