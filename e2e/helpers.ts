import { expect, type Page } from '@playwright/test';

export function uniqueName(prefix: string): string {
  return `${prefix}${Date.now().toString(36).slice(-6)}`;
}

export async function devLogin(page: Page, name: string): Promise<void> {
  await page.goto('/login');
  await page.fill('input[name="name"]', name);
  await page.click('form[action="/auth/dev"] button[type="submit"]');
  await expect(page).toHaveURL('/');
  await expect(page.locator('.site-user')).toContainText(name);
}

export async function enterRoom(page: Page, roomId: string): Promise<void> {
  await page.goto(`/rooms/${roomId}`);
  const enter = page.getByRole('button', { name: '进入' });
  if (await enter.isVisible().catch(() => false)) await enter.click();
  await expect(page.locator('.auditorium')).toBeVisible();
}

export async function openChat(page: Page): Promise<void> {
  await page.getByRole('button', { name: '聊天' }).click();
  await expect(page.locator('.chat')).toBeVisible();
}

export async function createRoom(
  page: Page,
  title: string,
  options: {
    needsApproval?: boolean;
    seatRows?: number;
    seatCols?: number;
    capacity?: number;
    mode?: 'bilibili' | 'cinema';
  } = {},
): Promise<string> {
  const response = await page.request.post('/api/rooms', {
    data: {
      title,
      note: '',
      mode: options.mode ?? 'bilibili',
      source: options.mode === 'cinema' ? '' : 'BV1GJ411x7h7',
      startAt: new Date(Date.now() + 5 * 60_000).toISOString(),
      endAt: new Date(Date.now() + 125 * 60_000).toISOString(),
      needsApproval: options.needsApproval ?? false,
      capacity: options.capacity ?? 48,
      seatRows: options.seatRows ?? 6,
      seatCols: options.seatCols ?? 8,
    },
  });
  const payload = (await response.json()) as { id?: string; error?: string };
  expect(response.ok(), payload.error ?? '创建放映厅失败').toBeTruthy();
  return payload.id as string;
}
