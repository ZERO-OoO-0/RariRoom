import { expect, test } from '@playwright/test';

import { createRoom, devLogin, openChat, uniqueName } from './helpers';

test('房主可以删除消息和禁言观众', async ({ browser }) => {
  const hostContext = await browser.newContext();
  const viewerContext = await browser.newContext();
  const host = await hostContext.newPage();
  const viewer = await viewerContext.newPage();

  const viewerName = uniqueName('观众');
  await devLogin(host, uniqueName('房主'));
  await devLogin(viewer, viewerName);
  const roomId = await createRoom(host, uniqueName('管理测试-'));

  await host.goto(`/rooms/${roomId}`);
  await host.getByRole('button', { name: '进入' }).click();
  await expect(host.locator('.auditorium')).toBeVisible();
  await openChat(host);

  await viewer.goto(`/rooms/${roomId}`);
  await viewer.getByRole('button', { name: '进入' }).click();
  await expect(viewer.locator('.auditorium')).toBeVisible();

  await viewer.locator('[data-seat="3"]').click();
  const quick = viewer.locator('.quick-composer input');
  await quick.fill('这条消息会被删除');
  await quick.press('Enter');
  await expect(host.locator('.chat__msg')).toContainText('这条消息会被删除');

  const target = host.locator('.chat__msg', { hasText: '这条消息会被删除' });
  await target.hover();
  await target.locator('.chat__delete').click();
  await expect(host.locator('.chat__msg')).toHaveCount(0);
  await openChat(viewer);
  await expect(viewer.locator('.chat__msg')).toHaveCount(0);

  await host.locator('.chat__tab').filter({ hasText: '成员' }).click();
  const member = host.locator('.member', { hasText: viewerName });
  await member.hover();
  await member.locator('.member__action').click();
  await expect(viewer.locator('.chat__notice')).toContainText('已被禁言');
  await expect(viewer.locator('.chat__compose input')).toBeDisabled();

  await member.hover();
  await member.locator('.member__action').click();
  await expect(viewer.locator('.chat__compose input')).toBeEnabled();

  await hostContext.close();
  await viewerContext.close();
});

test('直播片源使用官方活动播放器', async ({ page }) => {
  await page.route(/https:\/\/www\.bilibili\.com\/blackboard\/.*/, (route) => route.abort());
  await devLogin(page, uniqueName('直播房主'));

  const response = await page.request.post('/api/rooms', {
    data: {
      title: uniqueName('直播测试-'),
      note: '',
      source: 'https://live.bilibili.com/30527224',
      startAt: new Date(Date.now() + 5 * 60_000).toISOString(),
      endAt: new Date(Date.now() + 125 * 60_000).toISOString(),
      needsApproval: false,
      capacity: 20,
    },
  });
  const { id: roomId } = (await response.json()) as { id: string };

  await page.goto(`/rooms/${roomId}`);
  await page.getByRole('button', { name: '进入' }).click();
  await page.getByRole('button', { name: '开始' }).click();
  await expect(page.locator('iframe.screen__frame')).toBeVisible({ timeout: 20_000 });
  const src = await page.locator('iframe.screen__frame').getAttribute('src');
  expect(src).toContain('live-activity-player.html');
  expect(src).toContain('cid=30527224');
  await expect(page.locator('.screen__shield')).toHaveCount(0);
});
