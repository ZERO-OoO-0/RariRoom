import { expect, test } from '@playwright/test';

import { createRoom, devLogin, openChat, uniqueName } from './helpers';

test('首页可以打开，开发登录和登出都正常', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.home-hero__copy h1')).toHaveText('放映厅');
  await expect(page.locator('.home-hero__actions').getByRole('link', { name: '发起放映' })).toBeVisible();

  await page.getByRole('link', { name: '登录' }).click();
  await expect(page).toHaveURL(/\/login/);
  const name = uniqueName('观众');
  await page.fill('input[name="name"]', name);
  await page.click('form[action="/auth/dev"] button[type="submit"]');
  await expect(page).toHaveURL('/');
  await expect(page.locator('.site-user')).toContainText(name);

  await page.getByRole('button', { name: '登出' }).click();
  await expect(page.getByRole('link', { name: '登录' })).toBeVisible();
});

test('创建表单能读取 B 站信息并创建放映厅', async ({ page }) => {
  await devLogin(page, uniqueName('放映员'));
  await page.goto('/rooms/new');

  await page.fill('input[placeholder="B 站地址"]', 'https://www.bilibili.com/video/BV1GJ411x7h7');
  await page.getByRole('button', { name: '读取' }).click();
  await expect(page.locator('.probe')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.probe__info')).toContainText('Never Gonna Give You Up');

  const title = uniqueName('测试放映-');
  await page.fill('input[placeholder="片名"]', title);
  await page.getByRole('button', { name: '创建' }).click();
  await expect(page).toHaveURL(/\/rooms\/[a-z2-9]{8}/);
  await expect(page.locator('.entry-card__body h1')).toHaveText(title);

  await page.getByRole('button', { name: '进入' }).click();
  await expect(page.locator('.auditorium')).toBeVisible();
  await expect(page.locator('.screen__poster')).toBeVisible();
  await expect(page.getByRole('button', { name: '开始' })).toBeVisible();
  await expect(page.locator('.quick-composer input')).toBeVisible();
});

test('两个人同时入座、聊天、控制播放和结束放映', async ({ browser }) => {
  const hostContext = await browser.newContext();
  const viewerContext = await browser.newContext();
  const host = await hostContext.newPage();
  const viewer = await viewerContext.newPage();
  await host.route(/https:\/\/player\.bilibili\.com\/.*/, (route) => route.abort());
  await viewer.route(/https:\/\/player\.bilibili\.com\/.*/, (route) => route.abort());

  const hostName = uniqueName('房主');
  const viewerName = uniqueName('观众');
  await devLogin(host, hostName);
  await devLogin(viewer, viewerName);
  const roomId = await createRoom(host, uniqueName('双人放映-'));

  await host.goto(`/rooms/${roomId}`);
  await host.getByRole('button', { name: '进入' }).click();
  await expect(host.locator('.auditorium')).toBeVisible();

  await host.getByRole('button', { name: '开始' }).click();
  await expect(host.locator('iframe.screen__frame')).toBeVisible({ timeout: 20_000 });
  await expect(host.locator('iframe.screen__frame')).toHaveAttribute('src', /bvid=BV1GJ411x7h7/);

  await host.locator('[data-seat="5"]').click();
  await expect(host.locator('.seat--mine')).toHaveCount(1);

  const quick = host.locator('.quick-composer input');
  await quick.fill('欢迎来到测试放映');
  await quick.press('Enter');
  await expect(host.locator('.bubble')).toContainText('欢迎来到测试放映');
  await openChat(host);
  await expect(host.locator('.chat__msg')).toContainText('欢迎来到测试放映');

  await viewer.goto(`/rooms/${roomId}`);
  await viewer.getByRole('button', { name: '进入' }).click();
  await expect(viewer.locator('.auditorium')).toBeVisible();
  await expect(viewer.locator('iframe.screen__frame')).toBeVisible({ timeout: 20_000 });
  await expect(viewer.locator('.hallbar__online')).toContainText('2');

  await viewer.locator('[data-seat="12"]').click();
  await expect(viewer.locator('.seat--mine')).toHaveCount(1);
  const viewerQuick = viewer.locator('.quick-composer input');
  await viewerQuick.fill('晚上好，画面很清楚');
  await viewerQuick.press('Enter');

  await expect(host.locator('.chat__msg').last()).toContainText('晚上好，画面很清楚');
  await expect(host.locator('.bubble', { hasText: '晚上好，画面很清楚' })).toHaveCount(1);

  await openChat(viewer);
  await expect(viewer.locator('.chat__msg').first()).toContainText('欢迎来到测试放映');

  const beforePause = await viewer.locator('iframe.screen__frame').getAttribute('src');
  await host.getByRole('button', { name: '暂停' }).click();
  await expect
    .poll(async () => viewer.locator('iframe.screen__frame').getAttribute('src'))
    .not.toBe(beforePause);
  await expect(viewer.locator('iframe.screen__frame')).toHaveAttribute('src', /autoplay=0/);

  host.on('dialog', (dialog) => void dialog.accept());
  await host.getByRole('button', { name: '结束' }).click();
  await expect(viewer.locator('.screen__copy strong')).toHaveText('已结束');

  await hostContext.close();
  await viewerContext.close();
});

test('需要审核的放映：申请、房主同意、申请人进入', async ({ browser }) => {
  const hostContext = await browser.newContext();
  const viewerContext = await browser.newContext();
  const host = await hostContext.newPage();
  const viewer = await viewerContext.newPage();

  await devLogin(host, uniqueName('审核房主'));
  await devLogin(viewer, uniqueName('申请人'));
  const roomId = await createRoom(host, uniqueName('审核放映-'), { needsApproval: true });

  await host.goto(`/rooms/${roomId}`);
  await host.getByRole('button', { name: '进入' }).click();
  await expect(host.locator('.auditorium')).toBeVisible();
  await openChat(host);

  await viewer.goto(`/rooms/${roomId}`);
  await expect(viewer.getByRole('button', { name: '申请入场' })).toBeVisible();
  await viewer.getByRole('button', { name: '申请入场' }).click();
  await expect(viewer.locator('.entry-card__wait')).toContainText('等待房主');

  const modal = host.locator('.request-modal');
  await expect(modal).toBeVisible({ timeout: 15_000 });
  await modal.getByRole('button', { name: '同意' }).click();

  await expect(viewer.getByRole('button', { name: '进入' })).toBeVisible({ timeout: 20_000 });
  await viewer.getByRole('button', { name: '进入' }).click();
  await expect(viewer.locator('.auditorium')).toBeVisible();
  await expect(viewer.locator('.hallbar__online')).toContainText('2');

  await hostContext.close();
  await viewerContext.close();
});

test('管理页可以修改片名并开始放映', async ({ page }) => {
  await devLogin(page, uniqueName('管理房主'));
  const roomId = await createRoom(page, uniqueName('待管理-'));

  await page.goto(`/rooms/${roomId}/manage`);
  await expect(page.locator('.manage__head h1')).toBeVisible();
  const newTitle = uniqueName('改好的片名-');
  await page.locator('.panel input.input').first().fill(newTitle);
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page.locator('.form-note')).toContainText('已保存');
  await page.reload();
  await expect(page.locator('.manage__head h1')).toHaveText(newTitle);

  await page.getByRole('button', { name: '开始' }).click();
  await expect(page.locator('.manage__sub .badge')).toContainText('正在放映');
});
