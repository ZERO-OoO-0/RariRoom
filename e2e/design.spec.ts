import { expect, test } from '@playwright/test';

import { createRoom, devLogin, uniqueName } from './helpers';

test.use({ colorScheme: 'dark' });

test('品牌标识、主站图标与设计令牌都已生效', async ({ page }) => {
  await page.route(/https:\/\/player\.bilibili\.com\/.*/, (route) => route.abort());
  await page.goto('/');
  const mark = page.locator('.brand__mark');
  await expect(mark).toBeVisible();
  const markBox = await mark.boundingBox();
  expect(markBox?.width).toBe(34);
  expect(markBox?.height).toBe(34);

  const fills = await mark.evaluate((element) =>
    [...element.querySelectorAll('[fill]')].map((node) => node.getAttribute('fill')),
  );
  expect(fills).toContain('#63BCFC');
  expect(fills).toContain('#FB797C');
  expect(fills).toContain('#FFDB6F');
  expect(fills).toContain('#36CEBC');

  const mountain = await mark.evaluate((element) => {
    const group = element.querySelector<SVGGElement>('g[transform]');
    return {
      transform: group?.getAttribute('transform') ?? '',
      circles: [...(group?.querySelectorAll('circle') ?? [])].map((circle) => ({
        cx: circle.getAttribute('cx'),
        cy: circle.getAttribute('cy'),
        r: circle.getAttribute('r'),
      })),
      triangle: group?.querySelector('path')?.getAttribute('d') ?? '',
      square: [...(group?.querySelectorAll('rect') ?? [])].map((rect) => ({
        x: rect.getAttribute('x'),
        y: rect.getAttribute('y'),
        w: rect.getAttribute('width'),
      })),
    };
  });
  expect(mountain.transform).toBe('translate(36 12) scale(0.2)');
  expect(mountain.circles).toEqual([
    { cx: '67.5', cy: '72.5', r: '47' },
    { cx: '149', cy: '48', r: '22.5' },
  ]);
  expect(mountain.triangle).toBe('M135 86 168 144H102Z');
  expect(mountain.square).toEqual([{ x: '46', y: '135', w: '46' }]);

  const iconMask = await page.locator('.icon-house').first().evaluate((element) => {
    const style = getComputedStyle(element);
    return style.maskImage || (style as unknown as { webkitMaskImage: string }).webkitMaskImage;
  });
  expect(iconMask).toContain('house.svg');

  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    return {
      kumbh: document.fonts.check('16px "Kumbh Sans"'),
      outfit: document.fonts.check('16px "Outfit"'),
    };
  });
  expect(fonts.kumbh).toBe(true);
  expect(fonts.outfit).toBe(true);

  const topbar = await page.locator('.site-header').evaluate((element) => {
    const style = getComputedStyle(element);
    return { height: element.getBoundingClientRect().height, position: style.position };
  });
  expect(topbar.height).toBe(62);
  expect(topbar.position).toBe('fixed');

  const primary = await page
    .locator('.home-hero__actions .btn--primary')
    .evaluate((element) => {
      const style = getComputedStyle(element);
      return { radius: style.borderRadius, background: style.backgroundColor };
    });
  expect(primary.radius).toBe('999px');
  expect(primary.background).toBe('rgba(35, 165, 255, 0.1)');

  await devLogin(page, uniqueName('设计测试'));
  const avatarRadius = await page.locator('.site-user .avatar').evaluate((element) => {
    return getComputedStyle(element).borderRadius;
  });
  expect(avatarRadius).toBe('8%');
  await page.goto('/rooms/new');
  const panelRadius = await page.locator('.panel').first().evaluate((element) => getComputedStyle(element).borderRadius);
  expect(panelRadius).toBe('30px');

  const roomId = await createRoom(page, uniqueName('设计测试-'));
  await page.goto(`/rooms/${roomId}`);
  await page.getByRole('button', { name: '进入' }).click();
  await page.getByRole('button', { name: '开始' }).click();
  await expect(page.locator('.screen__copy')).toHaveCount(0);
  await expect(page.locator('.screen__frame')).toBeVisible({ timeout: 20_000 });
});

test('图标路由与静态资源可以访问', async ({ page }) => {
  const icon = await page.request.get('/icon.svg');
  expect(icon.ok()).toBe(true);
  const body = await icon.text();
  expect(body).toContain('#63BCFC');
  expect(body).toContain('linearGradient');

  const font = await page.request.get('/static/fonts/outfit/Outfit-Latin-Variable.woff2');
  expect(font.ok()).toBe(true);

  const house = await page.request.get('/static/img/icons/house.svg');
  expect(house.ok()).toBe(true);
});
