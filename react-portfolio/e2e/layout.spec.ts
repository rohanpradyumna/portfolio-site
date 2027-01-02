import { auditLayout } from './audit';
import { expect, openHome, next, test } from './support';
import { settle, VIEWS } from './views';

const SIZES = [
  { width: 320, height: 568 },
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  // On its side
  { width: 667, height: 375 },
  { width: 844, height: 390 },
];

// Calm, so that what is measured has stopped moving.
test.use({ contextOptions: { reducedMotion: 'reduce' } });

test.describe('fits every phone', () => {
  for (const view of VIEWS) {
    test(view.name, async ({ page }) => {
      test.setTimeout(90_000);
      for (const size of SIZES) {
        await page.setViewportSize(size);
        // Opened fresh at each size, as a visitor would.
        await page.evaluate(() => localStorage.clear()).catch(() => {});
        await view.open(page);
        await settle(page);
        expect.soft(await auditLayout(page, { within: view.within }), `${size.width}x${size.height}`).toEqual([]);
      }
    });
  }
});

test('each step fits on the first screen', async ({ page }) => {
  for (const size of SIZES.slice(1)) {
    await page.setViewportSize(size);
    await openHome(page);
    for (let i = 0; i < 7; i++) {
      await expect(page.getByText(`${i + 1} of 7`)).toBeInViewport({ ratio: 1 });
      await settle(page);
      for (const part of ['[data-step] h2', '[data-step] [data-open]', '[data-menu]', 'nav[aria-label="Work"] a']) {
        for (const el of await page.locator(part).all()) await expect.soft(el, `${part} at ${size.width}x${size.height}, step ${i + 1}`).toBeInViewport({ ratio: 1 });
      }
      await next(page).tap();
    }
    await page.evaluate(() => sessionStorage.clear());
  }
});

test('turning the phone keeps the step and what is open', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  await next(page).tap();
  await page.getByRole('button', { name: 'Menu' }).tap();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).tap();
  await expect(page.getByText('2 of 7')).toBeVisible();
});
