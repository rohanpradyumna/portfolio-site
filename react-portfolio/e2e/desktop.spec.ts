import type { Locator, Page } from '@playwright/test';
import { CONSULTING, LINKS } from '@/data/links';
import { brokenImages, expect, PAGE_TYPES, test } from './support';

/* A short look at the desktop site: that it is there, and that the phone's isn't. */

const openBoard = async (page: Page) => {
  await page.goto('/');
  await expect(page.locator('.corner')).not.toContainText('--:--');
};
const sticker = (page: Page, id: string) => page.getByRole('button', { name: id, exact: true });

/** Press and move at the speed of the screen, as a hand does: a move that outruns the frames isn't seen. */
const drag = async (page: Page, what: Locator, by: { x?: number; y?: number }) => {
  const frame = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const box = (await what.boundingBox())!;
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(from.x + ((by.x ?? 0) * i) / 10, from.y + ((by.y ?? 0) * i) / 10);
    await frame();
  }
  return () => page.mouse.up();
};

test('the board is the desktop one, with nothing of the phone’s', { tag: '@smoke' }, async ({ page }) => {
  await openBoard(page);
  await expect(sticker(page, 'linkedin · open my profile')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next card' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Work' }).getByRole('link')).toHaveText(['Experience', 'Projects']);
  for (const phoneOnly of ['[data-step]', '[data-menu]', '#pocket-menu', '#pocket-story']) await expect(page.locator(phoneOnly)).toHaveCount(0);
  await expect(page.getByText('1 of 7')).toHaveCount(0);
  expect(await brokenImages(page)).toEqual([]);
});

test.describe('before any script runs', () => {
  test.use({ javaScriptEnabled: false });
  test('a desktop never flashes the phone page', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Yo, I\'m Rohan, an AI product manager.').first()).toBeVisible();
    await expect(page.locator('[data-step]')).toBeHidden();
    await expect(page.locator('[data-menu]')).toBeHidden();
  });
});

test('the cards turn, and turn back', async ({ page }) => {
  await openBoard(page);
  await page.getByRole('button', { name: 'Next card' }).click();
  await page.getByRole('button', { name: 'Previous card' }).click();
  await expect(page.getByText('Yo, I\'m Rohan, an AI product manager.').first()).toBeInViewport();
});

test('a sticker opens, and can be dragged without opening', async ({ page }) => {
  await openBoard(page);
  const hats = page.getByRole('button', { name: 'what you get · pick a hat' });
  // Hovering waits for the board to stop arranging itself.
  await hats.hover();
  const before = (await hats.boundingBox())!;
  const letGo = await drag(page, hats, { x: -80, y: 40 });
  // It may slide on, or settle on the grid, once it is let go.
  expect((await hats.boundingBox())!.x).toBeLessThan(before.x - 50);
  await letGo();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await hats.click();
  await expect(page.getByRole('dialog', { name: 'What you get' })).toBeVisible();
});

test.describe('one press, one action', () => {
  test.use({ hasTouch: true });
  const presses = {
    mouse: (page: Page, id: string) => sticker(page, id).click(),
    touch: (page: Page, id: string) => sticker(page, id).tap(),
    // Held for a moment, as a finger does: letting go of Enter used to count as a second press.
    Enter: async (page: Page, id: string) => {
      await sticker(page, id).focus();
      await page.keyboard.press('Enter', { delay: 60 });
    },
    Space: async (page: Page, id: string) => {
      await sticker(page, id).focus();
      await page.keyboard.press('Space', { delay: 60 });
    },
    'Enter, held down': async (page: Page, id: string) => {
      await sticker(page, id).focus();
      for (let i = 0; i < 4; i++) await page.keyboard.down('Enter');
      await page.keyboard.up('Enter');
    },
  };

  for (const [how, press] of Object.entries(presses)) {
    test(how, async ({ page, context }) => {
      await context.route('https://www.linkedin.com/**', (route) => route.fulfill({ body: 'linkedin' }));
      await page.addInitScript(() => {
        const played: string[] = [];
        Object.assign(window, { played });
        HTMLMediaElement.prototype.play = async function () {
          played.push(this.src);
        };
      });
      await openBoard(page);
      const tabs: string[] = [];
      context.on('page', (p) => tabs.push(p.url()));
      const mail: string[] = [];
      page.on('request', (r) => r.url().startsWith('mailto:') && mail.push(r.url()));

      // A new tab, an email, a dialog and a song: one of each kind of thing a sticker does.
      await press(page, 'linkedin · open my profile');
      await expect.poll(() => tabs.length).toBeGreaterThan(0);
      await page.bringToFront();
      await press(page, 'beach · where i think best');
      await expect(page.getByRole('dialog')).toHaveCount(1);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await press(page, 'music · press play');
      await expect(page.getByRole('button', { name: /pause/ })).toBeVisible();
      expect(await page.evaluate(() => (window as unknown as { played: string[] }).played.length)).toBe(1);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await press(page, 'email me');
      // Anything that was going to happen twice has happened by now.
      await page.waitForTimeout(400);
      expect(tabs).toHaveLength(1);
      // WebKit hands mail links straight to the system, without a request to count.
      if (test.info().project.name === 'desktop-chromium') expect(mail).toEqual([LINKS.email]);
    });
  }
});

test('the consulting pill opens its page', async ({ page }) => {
  await openBoard(page);
  await page.getByRole('link', { name: CONSULTING.label }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Work with me' })).toBeVisible();
});

test('the lever on Rabbit holes can be dragged', async ({ page }) => {
  await page.goto('/wheel');
  // A raw drag is lost on a page whose script hasn't arrived. Holding a reel proves it has.
  const hold = page.getByRole('button', { name: 'Hold the subject' });
  await expect(async () => {
    await hold.click();
    await expect(hold).toHaveAttribute('aria-pressed', 'true', { timeout: 500 });
  }).toPass();
  const letGo = await drag(page, page.locator('[class*="knob"]'), { y: 180 });
  await letGo();
  await expect(page.getByRole('article')).toBeVisible();
});

test('every page fits laptops and big screens', async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => localStorage.setItem('council:intro-seen', '1'));
  for (const size of [{ width: 1024, height: 768 }, { width: 1440, height: 900 }, { width: 2560, height: 1440 }]) {
    await page.setViewportSize(size);
    for (const { path } of PAGE_TYPES) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect.soft(over, `${path} at ${size.width}`).toBeLessThanOrEqual(0);
    }
  }
});

test('making the window phone-sized swaps the page, and back', async ({ page }) => {
  await openBoard(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByText('1 of 7')).toBeVisible();
  await expect(sticker(page, 'linkedin · open my profile')).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(sticker(page, 'linkedin · open my profile')).toBeVisible();
  await expect(page.getByText('1 of 7')).toHaveCount(0);
});
