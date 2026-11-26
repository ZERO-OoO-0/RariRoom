import { expect, test } from '@playwright/test';

import { createRoom, devLogin, enterRoom, uniqueName } from './helpers';

test('创建页可以在 B 站片源与影院模式之间切换', async ({ page }) => {
  await devLogin(page, 'ZERO');
  await page.goto('/rooms/new');

  await page.getByRole('tab', { name: '影院模式' }).click();
  await expect(page.locator('.cinema-hint')).toContainText('分享标签页音频');
  await expect(page.locator('input[placeholder="B 站地址"]')).toHaveCount(0);
  await expect(page.locator('input[placeholder*="MyGO"]')).toBeVisible();

  await page.getByRole('tab', { name: 'B 站片源' }).click();
  await expect(page.locator('input[placeholder="B 站地址"]')).toBeVisible();
});

test('普通用户既能建 B 站放映，也能建影院模式', async ({ page }) => {
  await devLogin(page, uniqueName('普通用户-'));
  await page.goto('/rooms/new');
  await expect(page.getByRole('tab', { name: '影院模式' })).toBeEnabled();
  await expect(page.locator('input[placeholder="B 站地址"]')).toBeVisible();

  const bilibili = await page.request.post('/api/rooms', {
    data: {
      title: uniqueName('普通B站-'),
      mode: 'bilibili',
      source: 'BV1GJ411x7h7',
      startAt: new Date(Date.now() + 10 * 60_000).toISOString(),
      endAt: new Date(Date.now() + 70 * 60_000).toISOString(),
    },
  });
  expect(bilibili.ok()).toBeTruthy();

  const cinema = await page.request.post('/api/rooms', {
    data: {
      title: uniqueName('普通影院-'),
      mode: 'cinema',
      source: '',
      startAt: new Date(Date.now() + 10 * 60_000).toISOString(),
      endAt: new Date(Date.now() + 70 * 60_000).toISOString(),
    },
  });
  expect(cinema.ok()).toBeTruthy();
});

test('同一时间只允许一场影院模式放映', async ({ page }) => {
  await devLogin(page, 'ZERO');
  const first = await createRoom(page, uniqueName('影院A-'), { mode: 'cinema' });
  const second = await createRoom(page, uniqueName('影院B-'), { mode: 'cinema' });

  const startFirst = await page.request.post(`/api/rooms/${first}/lifecycle`, { data: { action: 'start' } });
  expect(startFirst.ok()).toBeTruthy();

  const startSecond = await page.request.post(`/api/rooms/${second}/lifecycle`, { data: { action: 'start' } });
  expect(startSecond.status()).toBe(409);

  await page.request.post(`/api/rooms/${first}/lifecycle`, { data: { action: 'end' } });
  const retrySecond = await page.request.post(`/api/rooms/${second}/lifecycle`, { data: { action: 'start' } });
  expect(retrySecond.ok()).toBeTruthy();

  await page.request.post(`/api/rooms/${second}/lifecycle`, { data: { action: 'end' } });
});

test('影院模式房间显示共享入口与等待画面', async ({ browser }) => {
  const host = await browser.newPage();
  await devLogin(host, 'ZERO');
  const roomId = await createRoom(host, uniqueName('影院放映-'), { mode: 'cinema' });

  await enterRoom(host, roomId);
  await expect(host.getByRole('button', { name: '开始共享屏幕' })).toBeVisible();
  await expect(host.locator('.stage--cinema')).toBeVisible();

  const viewer = await browser.newPage();
  await devLogin(viewer, uniqueName('影院观众-'));
  await enterRoom(viewer, roomId);
  await expect(viewer.getByText('等待放映者共享画面')).toBeVisible();
  await expect(viewer.getByText('影院模式 · 共享标签页')).toBeVisible();

  await host.close();
  await viewer.close();
});
