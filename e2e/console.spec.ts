import { expect, test } from '@playwright/test';

import { createRoom, devLogin, uniqueName } from './helpers';

test('页面水合与控制台没有未处理的错误', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (text.includes('Failed to load resource')) return;
    if (text.includes('net::ERR_FAILED')) return;
    problems.push(`console: ${text}`);
  });

  await page.route(/https:\/\/(player\.bilibili\.com|www\.bilibili\.com)\/.*/, (route) => route.abort());

  await page.goto('/');
  await expect(page.locator('.home-hero__copy h1')).toBeVisible();
  await page.goto('/login');
  await expect(page.locator('.login-card')).toBeVisible();

  await devLogin(page, uniqueName('控制台'));
  await page.goto('/rooms/new');
  await expect(page.locator('input[placeholder="B 站地址"]')).toBeVisible();

  const roomId = await createRoom(page, uniqueName('控制台测试-'));
  await page.goto(`/rooms/${roomId}`);
  await page.getByRole('button', { name: '进入' }).click();
  await expect(page.locator('.auditorium')).toBeVisible();
  await page.getByRole('button', { name: '开始' }).click();
  await expect(page.locator('iframe.screen__frame')).toBeVisible({ timeout: 20_000 });
  await page.goto(`/rooms/${roomId}/manage`);
  await expect(page.locator('.manage__head h1')).toBeVisible();

  const hydration = problems.filter(
    (item) => item.includes('Hydration') || item.includes('did not match') || item.includes('hydrat'),
  );
  expect(hydration, problems.join('\n')).toEqual([]);
  expect(problems, problems.join('\n')).toEqual([]);
});
