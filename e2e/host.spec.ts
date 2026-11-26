import { expect, test } from '@playwright/test';

import { createRoom, devLogin, uniqueName } from './helpers';

test('审核申请会以弹窗出现，房主可以直接同意', async ({ browser }) => {
  const hostContext = await browser.newContext();
  const viewerContext = await browser.newContext();
  const host = await hostContext.newPage();
  const viewer = await viewerContext.newPage();

  await devLogin(host, uniqueName('弹窗房主'));
  const viewerName = uniqueName('申请人');
  await devLogin(viewer, viewerName);
  const roomId = await createRoom(host, uniqueName('弹窗放映-'), { needsApproval: true });

  await host.goto(`/rooms/${roomId}`);
  await host.getByRole('button', { name: '进入' }).click();
  await expect(host.locator('.auditorium')).toBeVisible();
  await expect(host.locator('.request-modal')).toHaveCount(0);

  await viewer.goto(`/rooms/${roomId}`);
  await viewer.getByRole('button', { name: '申请入场' }).click();
  await expect(viewer.locator('.entry-card__wait')).toContainText('等待房主');

  const modal = host.locator('.request-modal');
  await expect(modal).toBeVisible();
  await expect(modal).toContainText(viewerName);
  await expect(modal).toContainText('申请加入放映');
  await expect(modal.locator('.avatar')).toBeVisible();
  await modal.getByRole('button', { name: '同意' }).click();

  await expect(viewer.getByRole('button', { name: '进入' })).toBeVisible({ timeout: 20_000 });
  await viewer.getByRole('button', { name: '进入' }).click();
  await expect(viewer.locator('.auditorium')).toBeVisible();

  await hostContext.close();
  await viewerContext.close();
});

test('管理边栏可以在放映界面实时改信息和座位', async ({ page }) => {
  await page.route(/https:\/\/player\.bilibili\.com\/.*/, (route) => route.abort());
  await devLogin(page, uniqueName('边栏房主'));
  const roomId = await createRoom(page, uniqueName('边栏放映-'));

  await page.goto(`/rooms/${roomId}`);
  await page.getByRole('button', { name: '进入' }).click();
  await expect(page.locator('.auditorium')).toBeVisible();

  await page.getByRole('button', { name: '管理', exact: true }).click();
  const panel = page.locator('.host-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('input').first()).toBeVisible();

  const newTitle = uniqueName('边栏改名-');
  await panel.getByLabel('片名').fill(newTitle);
  await panel.getByRole('button', { name: '保存' }).click();
  await expect(page.locator('.hallbar h1')).toHaveText(newTitle);

  await panel.getByLabel('排数').fill('4');
  await panel.getByLabel('列数').fill('5');
  await panel.getByRole('button', { name: '保存' }).click();
  await expect(page.locator('.seat')).toHaveCount(20);

  await panel.getByRole('button', { name: '开始' }).click();
  await expect(page.locator('.hallbar .badge')).toContainText('正在放映');
  await expect(page.locator('.screen__frame')).toBeVisible({ timeout: 20_000 });
});
