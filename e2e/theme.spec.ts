import { expect, test } from '@playwright/test';

test('主题切换写入 localStorage，刷新后保持', async ({ page }) => {
  await page.goto('/');
  const initial = await page.locator('html').getAttribute('data-theme');
  await page.locator('.theme-toggle').click();
  const next = initial === 'dark' ? 'light' : 'dark';

  await expect(page.locator('html')).toHaveAttribute('data-theme', next);
  await expect(page.locator('meta[name="theme-color"]')).toHaveCount(1);
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
    'content',
    next === 'dark' ? '#131517' : '#F8FAFC',
  );
  expect(await page.evaluate(() => window.localStorage.getItem('theme'))).toBe(next);

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', next);
});
