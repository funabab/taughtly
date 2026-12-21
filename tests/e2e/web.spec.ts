import { expect, test } from '@playwright/test';

test('companion renders and its API answers', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'SkillForge' })).toBeVisible();

  const response = await request.post('/api/rpc/health', { data: {} });
  expect(await response.json()).toEqual({ json: { service: 'web', status: 'ok' } });
});
