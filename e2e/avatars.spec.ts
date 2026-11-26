import { PrismaClient } from '@prisma/client';
import { expect, test } from '@playwright/test';

import { createRoom, devLogin, uniqueName } from './helpers';

process.env.DATABASE_URL ??= 'file:../data/rariroom.db';
const prisma = new PrismaClient();
const AVATAR =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=';

test.afterAll(async () => {
  await prisma.$disconnect();
});

test('用户头像进入座位，使用的是账号里的头像地址', async ({ page }) => {
  const name = uniqueName('头像');
  await devLogin(page, name);
  await prisma.user.update({
    where: { id: `dev:${name.toLowerCase()}` },
    data: { avatarUrl: AVATAR },
  });

  const roomId = await createRoom(page, uniqueName('头像放映-'));
  await page.goto(`/rooms/${roomId}`);
  await page.getByRole('button', { name: '进入' }).click();
  await expect(page.locator('.seat')).toHaveCount(48);

  await page.locator('[data-seat="0"]').click();
  await expect(page.locator('.seat--mine img')).toHaveAttribute('src', AVATAR);
  await expect(page.locator('.site-user img')).toHaveAttribute('src', AVATAR);
});
