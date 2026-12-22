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
    await page
      .getByRole('navigation', { name: 'Footer' })
      .getByRole('link', { name: link, exact: true })
      .click();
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

test('the landing page shows that only a matching answer can be published', async ({ page }) => {
  await page.goto('/#test');
  const outcome = page.locator('#test').getByRole('status');
  await expect(outcome).toContainText('Test passed');
  // The page may still be starting up, so the first click can be too early.
  await expect(async () => {
    await page.getByText('Delayed', { exact: true }).first().click();
    await expect(outcome).toContainText('expected “Delayed”, but found “In transit”');
  }).toPass();
  await expect(outcome).toContainText('Can’t be published');
});

test('the landing page fits every screen', async ({ page }) => {
  for (const width of [320, 768, 1024, 1280, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Teach Rovo by example.');
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(sideways, `${width}px`).toBe(0);
  }
});

test('the landing page reads as product copy, without hedges or placeholders', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'More of what skills can do' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Install the recorder' })).toBeVisible();
  const text = await page.locator('#content').innerText();
  for (const hedge of [
    /for now/i,
    /so far/i,
    /made up/i,
    /invented/i,
    /redrawn/i,
    /in development/i,
  ]) {
    expect(text).not.toMatch(hedge);
  }
});

test('a clip preview opens the narrated cut with captions, and Escape closes it', async ({
  page,
}) => {
  await page.goto('/#more');
  const preview = page.getByRole('button', {
    name: /^Watch with sound: Every answer comes with proof/,
  });
  const dialog = page.getByRole('dialog', { name: 'Every answer comes with proof' });
  // The first press can land before the page has hydrated, so press until the dialog opens.
  await expect(async () => {
    await preview.click();
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  const video = dialog.locator('video');
  await expect(video).toHaveAttribute('src', '/clips/proof-links-narrated.mp4');
  await expect(video).toHaveAttribute('preload', 'none');
  await expect(video.locator('track[kind="captions"]')).toHaveAttribute(
    'src',
    '/clips/proof-links.vtt',
  );
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('the hero demo starts on request and returns focus on Escape', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.getByText('Play it again')).toHaveCount(0);
  await expect(page.locator('video[autoplay], video[loop]')).toHaveCount(0);
  await expect(page.locator('iframe')).toHaveCount(0);
  const trigger = page.getByRole('button', { name: 'Watch demo' });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const player = page.getByRole('dialog');
  await expect(player).toBeVisible();
  await expect(player.locator('iframe')).toHaveAttribute(
    'src',
    /^https:\/\/www\.youtube-nocookie\.com\/embed\/lYODDmthUOw\?/,
  );
  await expect(player.getByRole('link', { name: 'Open on YouTube' })).toHaveAttribute(
    'href',
    'https://youtu.be/lYODDmthUOw',
  );
  await page.keyboard.press('Escape');
  await expect(player).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(page.locator('iframe')).toHaveCount(0);
});

test('feature videos preview silently on hover and keyboard focus only', async ({ page }) => {
  await page.goto('/#more', { waitUntil: 'networkidle' });
  const rows = page.locator('#more button[aria-haspopup="dialog"]');
  await expect(rows).toHaveCount(5);
  const first = rows.first().locator('video');
  await expect(first).toHaveJSProperty('paused', true);
  await rows.first().hover();
  await expect(first).toHaveJSProperty('muted', true);
  await expect.poll(() => first.evaluate((v) => v.currentTime)).toBeGreaterThan(0);
  await page.locator('#more-title').hover();
  await expect(first).toHaveJSProperty('paused', true);
  await rows.first().focus();
  await page.keyboard.press('Tab');
  const second = rows.nth(1).locator('video');
  await expect(second).toHaveJSProperty('paused', false);
  await page.keyboard.press('Tab');
  await expect(second).toHaveJSProperty('paused', true);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await rows.first().hover();
  await expect(first).toHaveJSProperty('paused', true);
});

test('the mobile menu supports keyboard navigation and closes on selection', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/', { waitUntil: 'networkidle' });
  const menu = page.locator('header summary');
  const nav = page.getByRole('navigation', { name: 'Main' });
  await menu.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(nav.getByRole('link', { name: 'How it works' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await expect(nav).toBeHidden();
  await menu.click();
  await nav.getByRole('link', { name: 'Demos' }).click();
  await expect(nav).toBeHidden();
  await expect(page.locator('#more-title')).toBeInViewport();
});
