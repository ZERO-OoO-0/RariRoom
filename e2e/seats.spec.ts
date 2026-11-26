import { expect, test } from '@playwright/test';

import { createRoom, devLogin, uniqueName } from './helpers';

test('创建时可以改行数和列数，座位里没有过道', async ({ page }) => {
  await devLogin(page, uniqueName('座位房主'));
  const roomId = await createRoom(page, uniqueName('小厅-'), {
    seatRows: 4,
    seatCols: 5,
    capacity: 20,
  });

  await page.goto(`/rooms/${roomId}`);
  await page.getByRole('button', { name: '进入' }).click();
  await expect(page.locator('.auditorium')).toBeVisible();
  await expect(page.locator('.seat')).toHaveCount(20);
  await expect(page.locator('.seat-aisle')).toHaveCount(0);
  await expect(page.locator('.seat-row__label')).toHaveText(['A', 'B', 'C', 'D']);
  await expect(page.locator('.seat[aria-label="空座 D5"]')).toHaveCount(1);
});

test('最小的 2 排 × 2 列也能创建', async ({ page }) => {
  await devLogin(page, uniqueName('小座房主'));
  const roomId = await createRoom(page, uniqueName('最小厅-'), {
    seatRows: 2,
    seatCols: 2,
    capacity: 4,
  });

  await page.goto(`/rooms/${roomId}`);
  await page.getByRole('button', { name: '进入' }).click();
  await expect(page.locator('.seat')).toHaveCount(4);
  await expect(page.locator('.seat-row__label')).toHaveText(['A', 'B']);
  await expect(page.locator('.seat[aria-label="空座 B2"]')).toHaveCount(1);
});

test('管理页可以改行数和列数，座位随之重建', async ({ page }) => {
  await devLogin(page, uniqueName('改座房主'));
  const roomId = await createRoom(page, uniqueName('改座-'), {
    seatRows: 4,
    seatCols: 5,
    capacity: 20,
  });

  await page.goto(`/rooms/${roomId}/manage`);
  await page.getByLabel('排数').fill('5');
  await page.getByLabel('列数').fill('6');
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page.locator('.form-note')).toContainText('已保存');

  await page.goto(`/rooms/${roomId}`);
  await page.getByRole('button', { name: '进入' }).click();
  await expect(page.locator('.seat')).toHaveCount(30);
  await expect(page.locator('.seat-row__label')).toHaveText(['A', 'B', 'C', 'D', 'E']);
});
