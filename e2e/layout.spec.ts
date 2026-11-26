import { expect, test } from '@playwright/test';

import { createRoom, devLogin, openChat, uniqueName } from './helpers';

async function metrics(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const rect = (selector: string) => {
      const element = document.querySelector<HTMLElement>(selector);
      return element ? element.getBoundingClientRect().toJSON() : null;
    };
    const seats = [...document.querySelectorAll<HTMLElement>('.seat')].map((seat) =>
      seat.getBoundingClientRect(),
    );
    const chat = document.querySelector<HTMLElement>('.chat');
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      screen: rect('.screen'),
      quick: rect('.quick-composer'),
      chat: rect('.chat'),
      chatDisplay: chat ? getComputedStyle(chat).display : 'none',
      seatsBottom: seats.length ? Math.max(...seats.map((seat) => seat.bottom)) : 0,
      seatCount: seats.length,
      seatSize: seats.length ? seats[0].width : 0,
      scrollWidth: document.documentElement.scrollWidth,
    };
  });
}

test('1440×900 下屏幕、全部座位和输入条同时在窗口内', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await devLogin(page, uniqueName('桌面房主'));
  const roomId = await createRoom(page, uniqueName('桌面布局-'));

  await page.goto(`/rooms/${roomId}`);
  await page.getByRole('button', { name: '进入' }).click();
  await expect(page.locator('.auditorium')).toBeVisible();
  await expect(page.locator('.seat')).toHaveCount(48);

  const before = await metrics(page);
  expect(before.scrollWidth).toBeLessThanOrEqual(before.width + 1);
  expect(before.screen!.bottom).toBeLessThanOrEqual(before.height);
  expect(before.seatsBottom).toBeLessThanOrEqual(before.height);
  expect(before.quick!.bottom).toBeLessThanOrEqual(before.height);
  expect(before.chatDisplay).toBe('none');
  expect(before.seatSize).toBeGreaterThanOrEqual(32);

  await page.setViewportSize({ width: 1024, height: 768 });
  await page.waitForTimeout(250);
  const smallerWindow = await metrics(page);
  expect(smallerWindow.seatSize).toBeLessThan(before.seatSize);
  expect(smallerWindow.seatSize).toBeGreaterThanOrEqual(26);
  expect(smallerWindow.seatsBottom).toBeLessThanOrEqual(smallerWindow.height);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(250);

  await openChat(page);
  const opened = await metrics(page);
  expect(opened.screen!.right).toBeLessThanOrEqual(opened.chat!.left + 1);
  expect(opened.screen!.bottom).toBeLessThanOrEqual(opened.height);
  expect(opened.scrollWidth).toBeLessThanOrEqual(opened.width + 1);

  await page.getByRole('button', { name: '收起聊天' }).click();
  await expect(page.locator('.chat')).toBeHidden();

  await page.getByRole('button', { name: '全屏' }).click();
  await expect(page.locator('.auditorium')).toHaveClass(/is-theater/);
  await expect(page.locator('.hall__seats')).toBeHidden();
  await expect(page.locator('.quick-composer')).toBeHidden();
  await expect(page.locator('.chat')).toBeVisible();
  await expect(page.locator('.screen')).toBeVisible();
  await page.getByRole('button', { name: '退出全屏' }).click();
  await expect(page.locator('.auditorium')).not.toHaveClass(/is-theater/);
});

test('1280×800 下同样不溢出，聊天展开不盖住屏幕', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await devLogin(page, uniqueName('小屏房主'));
  const roomId = await createRoom(page, uniqueName('小屏布局-'));

  await page.goto(`/rooms/${roomId}`);
  await page.getByRole('button', { name: '进入' }).click();
  await expect(page.locator('.auditorium')).toBeVisible();

  const before = await metrics(page);
  expect(before.scrollWidth).toBeLessThanOrEqual(before.width + 1);
  expect(before.screen!.bottom).toBeLessThanOrEqual(before.height);
  expect(before.seatsBottom).toBeLessThanOrEqual(before.height);
  expect(before.quick!.bottom).toBeLessThanOrEqual(before.height);

  await openChat(page);
  const opened = await metrics(page);
  expect(opened.screen!.right).toBeLessThanOrEqual(opened.chat!.left + 1);
});

test('10 排 × 12 列的大厅也能同屏放下', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await devLogin(page, uniqueName('大厅房主'));
  const roomId = await createRoom(page, uniqueName('大厅布局-'), {
    seatRows: 10,
    seatCols: 12,
    capacity: 120,
  });

  await page.goto(`/rooms/${roomId}`);
  await page.getByRole('button', { name: '进入' }).click();
  await expect(page.locator('.seat')).toHaveCount(120);

  const value = await metrics(page);
  expect(value.scrollWidth).toBeLessThanOrEqual(value.width + 1);
  expect(value.screen!.bottom).toBeLessThanOrEqual(value.height);
  expect(value.screen!.width).toBeGreaterThanOrEqual(180);
  expect(value.seatsBottom).toBeLessThanOrEqual(value.height);
  expect(value.quick!.bottom).toBeLessThanOrEqual(value.height);
  await expect(page.locator('.seat-row__label')).toHaveText(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']);
});

test('窄屏 12 列也会把座位缩到窗口内', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await devLogin(page, uniqueName('窄屏房主'));
  const roomId = await createRoom(page, uniqueName('窄屏布局-'), {
    seatRows: 6,
    seatCols: 12,
    capacity: 72,
  });

  await page.goto(`/rooms/${roomId}`);
  await page.getByRole('button', { name: '进入' }).click();
  await expect(page.locator('.seat')).toHaveCount(72);

  const value = await metrics(page);
  expect(value.scrollWidth).toBeLessThanOrEqual(value.width + 1);
  expect(value.seatsBottom).toBeLessThanOrEqual(value.height);
  expect(value.seatSize).toBeLessThan(26);
});

test('手机宽度下聊天是底部抽屉，不遮挡屏幕', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await devLogin(page, uniqueName('手机房主'));
  const roomId = await createRoom(page, uniqueName('手机布局-'));

  await page.goto(`/rooms/${roomId}`);
  await page.getByRole('button', { name: '进入' }).click();
  await expect(page.locator('.auditorium')).toBeVisible();
  await expect(page.locator('.seat')).toHaveCount(48);

  const before = await metrics(page);
  expect(before.scrollWidth).toBeLessThanOrEqual(before.width + 1);
  expect(before.screen!.bottom).toBeLessThanOrEqual(before.height);
  expect(before.seatsBottom).toBeLessThanOrEqual(before.height);
  expect(before.quick!.bottom).toBeLessThanOrEqual(before.height);

  await openChat(page);
  const opened = await metrics(page);
  expect(opened.chat!.top).toBeGreaterThanOrEqual(opened.screen!.bottom);
  await expect(page.locator('.chat__compose input')).toBeVisible();
  await page.getByRole('button', { name: '收起聊天' }).click();
  await expect(page.locator('.chat')).toBeHidden();
});
