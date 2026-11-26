import { prisma } from './prisma.ts';
import type { User } from '@prisma/client';

export interface ExternalProfile {
  id: string;
  username: string;
  avatarUrl?: string | null;
}

/** 登录成功后建档 / 更新昵称与头像。 */
export async function upsertUser(profile: ExternalProfile): Promise<User> {
  const existing = await prisma.user.findUnique({ where: { id: profile.id } });
  if (existing) {
    return prisma.user.update({
      where: { id: profile.id },
      data: {
        username: profile.username,
        avatarUrl: profile.avatarUrl ?? existing.avatarUrl,
        lastLoginAt: new Date(),
      },
    });
  }
  return prisma.user.create({
    data: {
      id: profile.id,
      username: profile.username,
      avatarUrl: profile.avatarUrl ?? null,
      lastLoginAt: new Date(),
    },
  });
}

/** 开发登录：`dev:<名字>` 作为 id，只在 RARIROOM_DEV_LOGIN=1 时可用。 */
export async function devLogin(name: string): Promise<User> {
  const clean = name.trim().slice(0, 20);
  if (!clean) throw new Error('请输入名字');
  return upsertUser({
    id: `dev:${clean.toLowerCase()}`,
    username: clean,
    avatarUrl: null,
  });
}
