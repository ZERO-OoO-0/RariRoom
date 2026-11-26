import { expect, test } from '@playwright/test';
import sharp from 'sharp';

import { createRoom, devLogin, uniqueName } from './helpers';

const PNG = await sharp({
  create: { width: 640, height: 360, channels: 3, background: { r: 37, g: 99, b: 235 } },
})
  .png()
  .toBuffer();

test('创建页可以选封面，管理页可以替换与删除', async ({ page }) => {
  await devLogin(page, uniqueName('封面界面-'));
  const title = uniqueName('封面界面房间-');
  await page.goto('/rooms/new');
  await page.getByRole('tab', { name: '影院模式' }).click();
  await page.locator('input[placeholder*="MyGO"]').fill(title);
  await page.locator('.cover-picker input[type="file"]').setInputFiles({
    name: 'cover.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await expect(page.locator('.cover-picker__preview img')).toBeVisible();
  await page.getByRole('button', { name: '创建' }).click();
  await page.waitForURL(/\/rooms\/[a-z0-9]{6,}$/, { timeout: 20_000 });
  const roomId = page.url().split('/').pop() as string;
  await page.goto(`/rooms/${roomId}/manage`);
  const image = page.locator('.manage-cover__preview img');
  await expect(image).toBeVisible();

  const firstSrc = await image.getAttribute('src');
  await page.locator('.manage-cover input[type="file"]').setInputFiles({
    name: 'cover2.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await expect
    .poll(async () => image.getAttribute('src'))
    .not.toBe(firstSrc);

  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: '删除' }).click();
  await expect(page.locator('.manage-cover__mark')).toBeVisible();
});

test('封面可以上传、替换与删除，旧文件会被清理', async ({ page }) => {
  await devLogin(page, uniqueName('封面测试-'));
  const roomId = await createRoom(page, uniqueName('封面房间-'));

  const first = await page.request.post(`/api/rooms/${roomId}/cover`, {
    multipart: { cover: { name: 'cover.png', mimeType: 'image/png', buffer: PNG } },
  });
  expect(first.ok()).toBeTruthy();
  const firstBody = (await first.json()) as { cover: string };
  expect(firstBody.cover).toMatch(/^\/api\/covers\/.+\.webp$/);

  const image = await page.request.get(firstBody.cover);
  expect(image.status()).toBe(200);
  expect(image.headers()['content-type']).toBe('image/webp');
  expect((await image.body()).length).toBeGreaterThan(0);

  const second = await page.request.post(`/api/rooms/${roomId}/cover`, {
    multipart: { cover: { name: 'cover2.png', mimeType: 'image/png', buffer: PNG } },
  });
  expect(second.ok()).toBeTruthy();
  const secondBody = (await second.json()) as { cover: string };
  expect(secondBody.cover).not.toBe(firstBody.cover);

  const oldImage = await page.request.get(firstBody.cover);
  expect(oldImage.status()).toBe(404);

  const removed = await page.request.delete(`/api/rooms/${roomId}/cover`);
  expect(removed.ok()).toBeTruthy();

  const afterRemove = await page.request.get(secondBody.cover);
  expect(afterRemove.status()).toBe(404);
});
