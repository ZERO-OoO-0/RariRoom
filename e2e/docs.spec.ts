import { expect, test } from '@playwright/test';

test('文档页可以直接打开，包含使用说明与往期放映入口', async ({ page }) => {
  await page.goto('/');
  await page.locator('.site-nav__link[aria-label="文档"]').click();
  await expect(page).toHaveURL('/docs');
  await expect(page.locator('.docs__head h1')).toHaveText('使用说明');
  await expect(page.locator('#start')).toContainText('进入放映厅');
  await expect(page.locator('#create')).toContainText('2–10 排、2–12 列');
  await expect(page.locator('#archive')).toContainText('每页 10 场');
  await expect(page.locator('#roadmap')).toHaveCount(0);
  await expect(page.locator('.docs__foot a[href="/archive"]')).toBeVisible();
  await expect(page.locator('.docs__foot')).toBeVisible();
});
