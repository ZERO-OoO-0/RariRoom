import { expect, test } from '@playwright/test';

import { createRoom, devLogin, uniqueName } from './helpers';

test('已结束的放映进入往期页，可按片名搜索，首页只留入口', async ({ page }) => {
  await devLogin(page, uniqueName('归档房主-'));
  const title = uniqueName('归档测试-');
  const roomId = await createRoom(page, title);

  await page.request.post(`/api/rooms/${roomId}/lifecycle`, { data: { action: 'start' } });
  await page.request.post(`/api/rooms/${roomId}/lifecycle`, { data: { action: 'end' } });

  await page.goto('/');
  await expect(page.locator('.archive-entry')).toBeVisible();
  await expect(page.getByRole('heading', { name: title })).toHaveCount(0);

  await page.goto(`/archive?q=${encodeURIComponent(title)}`);
  await expect(page.locator('.archive-item')).toHaveCount(1);
  await expect(page.locator('.archive-item')).toContainText(title);
  await expect(page.locator('.archive__summary')).toContainText('共 1 场');
});
