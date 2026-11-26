import { expect, test } from '@playwright/test';

import { devLogin, uniqueName } from './helpers';

test('点播 iframe 在浏览器里能自动开始播放', async ({ page }) => {
  await devLogin(page, uniqueName('自动播放'));
  const response = await page.request.post('/api/rooms', {
    data: {
      title: uniqueName('自动播放测试-'),
      note: '',
      source: 'BV1GJ411x7h7',
      startAt: new Date(Date.now() + 5 * 60_000).toISOString(),
      endAt: new Date(Date.now() + 125 * 60_000).toISOString(),
      needsApproval: false,
      capacity: 10,
    },
  });
  const { id: roomId } = (await response.json()) as { id: string };

  await page.goto(`/rooms/${roomId}`);
  await page.getByRole('button', { name: '进入' }).click();
  await page.getByRole('button', { name: '开始' }).click();
  await expect(page.locator('iframe.screen__frame')).toBeVisible({ timeout: 20_000 });

  await page.waitForTimeout(6000);
  const frame = page.frames().find((item) => item.url().includes('player.bilibili.com'));
  expect(frame, `frames: ${page.frames().map((item) => item.url()).join(' | ')}`).toBeTruthy();
  const video = frame!.locator('video');
  await expect(video).toBeAttached({ timeout: 20_000 });
  await expect
    .poll(() => video.evaluate((element) => (element as HTMLVideoElement).readyState), { timeout: 30_000 })
    .toBeGreaterThan(0);
  await expect
    .poll(() => video.evaluate((element) => (element as HTMLVideoElement).paused), { timeout: 20_000 })
    .toBe(false);
  const state = await video.evaluate((element) => {
    const media = element as HTMLVideoElement;
    return { paused: media.paused, muted: media.muted, currentTime: media.currentTime, readyState: media.readyState };
  });
  console.log('video state', state);
  expect(state.readyState).toBeGreaterThan(0);
  expect(state.paused).toBe(false);

  await page.getByRole('button', { name: '暂停' }).click();
  await expect(page.locator('iframe.screen__frame')).toHaveAttribute('src', /autoplay=0/);
  await page.waitForTimeout(2500);
  const pausedFrame = page.frames().find((item) => item.url().includes('player.bilibili.com'));
  expect(pausedFrame).toBeTruthy();
  const pausedVideo = pausedFrame!.locator('video');
  await expect(pausedVideo).toBeAttached({ timeout: 20_000 });
  await expect.poll(() => pausedVideo.evaluate((element) => (element as HTMLVideoElement).paused)).toBe(true);

  await page.getByRole('button', { name: '播放' }).click();
  await expect(page.locator('iframe.screen__frame')).toHaveAttribute('src', /autoplay=1/);
  await page.waitForTimeout(4000);
  const resumedFrame = page.frames().find((item) => item.url().includes('player.bilibili.com'));
  const resumedVideo = resumedFrame!.locator('video');
  await expect(resumedVideo).toBeAttached({ timeout: 20_000 });
  await expect.poll(() => resumedVideo.evaluate((element) => (element as HTMLVideoElement).paused)).toBe(false);
});
