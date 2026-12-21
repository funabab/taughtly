import { expect, test } from '@playwright/test';

test('companion renders and its API answers', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  const response = await request.post('/api/rpc/health', { data: {} });
  expect(await response.json()).toEqual({ json: { service: 'web', status: 'ok' } });
});

test('public pages link to each other, fit a small phone and stay out of search while in draft', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  for (const [link, heading] of [
    ['Privacy', 'Privacy policy'],
    ['Terms', 'Terms of use'],
    ['Support', 'Support'],
  ] as const) {
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: link }).click();
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await expect(page).toHaveTitle(`${heading} | Taughtly`);
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(sideways, heading).toBe(0);
    // Unfinished legal text must never be mistaken for the real thing.
    const unfinished = await page.locator('mark').count();
    if (unfinished > 0) {
      await expect(page.getByText('Draft. These pages need')).toBeVisible();
      await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', 'noindex');
    }
  }
});

test('the privacy policy states the Chrome Web Store Limited Use promise', async ({ page }) => {
  await page.goto('/privacy');
  await expect(page.locator('#content')).toContainText(
    'will adhere to the Chrome Web Store User Data Policy, including the Limited Use requirements',
  );
});
