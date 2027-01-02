import type { Page } from '@playwright/test';
import { expect, goToStep, MENU, openHome, openMenu, PAGE_TYPES, test } from './support';

/* The same menu on every page. What it does on the homepage itself is in home.spec. */

const open = async (page: Page, path: string, heading: string) => {
  await page.addInitScript(() => localStorage.setItem('council:intro-seen', '1'));
  await page.goto(path);
  await expect(page.getByRole('heading', { name: heading, exact: true }).first()).toBeVisible();
};

test.describe('on every kind of page', () => {
  for (const { path, heading } of PAGE_TYPES.slice(1)) {
    test(`${path} has the whole menu, and it shuts again`, async ({ page }) => {
      await open(page, path, heading);
      const menu = await openMenu(page);
      await expect(menu.getByRole('listitem')).toHaveText(MENU.map((m) => m.name));
      for (const { name, page: to, away } of MENU) {
        const link = menu.getByRole('link', { name, exact: true });
        await expect(link).toHaveAttribute('href', new RegExp(`^${to ? `${to}$` : (away ?? '/#')}`));
        if (to === path) await expect(link).toHaveAttribute('aria-current', 'page');
        else await expect(link).not.toHaveAttribute('aria-current');
      }
      // Each way out leaves you where you were, with the keyboard back on the button.
      const button = page.getByRole('button', { name: 'Menu' });
      await menu.getByRole('button', { name: 'Close' }).tap();
      await expect(menu).toBeHidden();
      await expect(button).toBeFocused();
      await openMenu(page);
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      await openMenu(page);
      await page.goBack();
      await expect(menu).toBeHidden();
      expect(new URL(page.url()).pathname).toBe(path);
    });
  }
});

// The writing page is a static file with a menu of its own, so it is checked as well as a React one.
for (const from of PAGE_TYPES.filter((p) => ['/experience', '/blog.html'].includes(p.path))) {
  test.describe(`from ${from.path}`, () => {
    for (const { name, page: to, opens } of MENU) {
      if (to === from.path || (!to && !opens)) continue;
      test(`${name} ${opens ? 'opens over the homepage' : `goes to ${to}`}`, async ({ page }) => {
        await open(page, from.path, from.heading);
        const menu = await openMenu(page);
        await menu.getByRole('link', { name, exact: true }).tap();
        if (opens) {
          await expect(page.getByRole('dialog', { name: opens })).toBeVisible({ timeout: 20_000 });
          await page.keyboard.press('Escape');
          await expect(page.getByRole('dialog')).toHaveCount(0);
          await expect(page.getByText('1 of 7')).toBeVisible();
        }
        await expect.poll(() => new URL(page.url()).pathname).toBe(to ?? '/');
        const arrived = PAGE_TYPES.find((p) => p.path === (to ?? '/'))!;
        await expect(page.getByRole('heading', { name: arrived.heading, exact: true }).first()).toBeVisible();
      });
    }
  });
}

test.describe('over something full-screen', () => {
  for (const { step, action, dialog } of [
    { step: 'A few hats', action: 'Try one on', dialog: 'What you get' },
    { step: 'Good espresso', action: 'Brew one', dialog: 'How an espresso is made' },
  ]) {
    test(`${dialog}: Escape shuts only the menu, and a place in it still opens`, async ({ page }) => {
      await openHome(page);
      await goToStep(page, step);
      await page.getByRole('button', { name: action }).tap();
      const under = page.getByRole('dialog', { name: dialog });
      await expect(under).toBeVisible({ timeout: 20_000 });
      await under.getByRole('button', { name: 'Menu' }).tap();
      const menu = page.getByRole('dialog', { name: 'Menu' });
      await expect(menu).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      await expect(under).toBeVisible();
      await under.getByRole('button', { name: 'Menu' }).tap();
      await menu.getByRole('link', { name: 'Consulting', exact: true }).tap();
      await expect(page.getByRole('heading', { level: 1, name: 'Work with me' })).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });
  }
});
