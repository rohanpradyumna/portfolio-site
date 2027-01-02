import type { Page } from '@playwright/test';
import { STARTERS } from '@/data/council/starters';
import { expect, goToStep, openCouncil, openHome, openMenu, PAGES } from './support';

export interface View {
  name: string;
  open: (page: Page) => Promise<void>;
  /** What to look at, when something is open over the page. */
  within?: string;
}

const DIALOG = '[aria-modal="true"]';

const fromStep = (step: string, button: string) => async (page: Page) => {
  await openHome(page);
  await goToStep(page, step);
  await page.getByRole('button', { name: button }).tap();
  await expect(page.locator(DIALOG)).toBeVisible({ timeout: 20_000 });
};

const openPage = (path: string, heading: string) => async (page: Page) => {
  await page.goto(path);
  await expect(page.getByRole('heading', { name: heading, exact: true }).first()).toBeVisible();
};

/** Everything a phone can show, for the checks that look at all of it. */
export const VIEWS: View[] = [
  ...['Yo, I’m Rohan', 'A few hats', 'Good espresso', 'The Council', 'Rabbit holes', 'Writing', 'Say hi'].map((step) => ({
    name: `homepage, ${step}`,
    open: async (page: Page) => {
      await openHome(page);
      await goToStep(page, step);
    },
  })),
  {
    name: 'menu',
    within: DIALOG,
    open: async (page) => {
      await openHome(page);
      await page.getByRole('button', { name: 'Menu' }).tap();
    },
  },
  ...['/experience', '/blog.html'].map((path) => ({
    name: `menu, on ${path}`,
    within: '[aria-modal="true"], dialog[open]',
    open: async (page: Page) => {
      await page.goto(path);
      await openMenu(page);
    },
  })),
  { name: 'My story', within: DIALOG, open: fromStep('Yo, I’m Rohan', 'My story') },
  { name: 'hat rack', within: DIALOG, open: fromStep('A few hats', 'Try one on') },
  {
    name: 'espresso film',
    within: DIALOG,
    open: async (page) => {
      await fromStep('Good espresso', 'Brew one')(page);
      const film = page.locator(DIALOG);
      await expect(film.getByRole('heading', { level: 3 })).toBeVisible({ timeout: 20_000 });
      const pause = film.getByRole('button', { name: 'Pause' });
      if (await pause.isVisible()) await pause.tap();
      for (let i = 0; i < 2; i++) await film.getByRole('button', { name: 'Next step' }).tap();
      await expect(film.getByRole('heading', { level: 3, name: 'Ground fine' })).toBeVisible();
    },
  },
  ...PAGES.slice(1)
    .filter((p) => p.path !== '/council' && p.path !== '/wheel')
    .map(({ path, heading }) => ({ name: path, open: openPage(path, heading) })),
  {
    name: '/wheel with a ticket',
    open: async (page) => {
      await page.goto('/wheel');
      await page.getByRole('button', { name: 'Pull' }).tap();
      await expect(page.getByRole('article')).toBeVisible();
    },
  },
  { name: '/council', open: openCouncil },
  {
    name: '/council with a seat open',
    open: async (page) => {
      await openCouncil(page);
      await page.getByRole('button', { name: /^Stoic lens, with/ }).tap();
      await expect(page.getByText('Always ends up asking').first()).toBeVisible();
    },
  },
  {
    name: '/council in conversation',
    open: async (page) => {
      await openCouncil(page);
      await page.getByRole('button', { name: STARTERS[0].question }).tap();
      await expect(page.getByText(STARTERS[0].opening.followUpQuestion!)).toBeVisible({ timeout: 20_000 });
      await expect(page.getByRole('button', { name: /^Push back/ })).toBeVisible();
    },
  },
  {
    name: '/council introduction',
    within: DIALOG,
    open: async (page) => {
      await page.goto('/council');
      await expect(page.getByRole('dialog', { name: 'Meet the council' }).getByRole('button', { name: 'Skip' })).toBeVisible();
    },
  },
];

/** Lets entrances and smooth scrolling finish, so that what is measured is what stays. */
export async function settle(page: Page) {
  await page.waitForFunction(() => document.fonts.status === 'loaded');
  await page.evaluate(async () => {
    const moving = () =>
      document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().endTime !== Infinity);
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const where = () => [...document.querySelectorAll('h1, h2, h3, button, a')].map((e) => e.getBoundingClientRect().top + e.getBoundingClientRect().left).join();
    const end = performance.now() + 3000;
    let last = '';
    let still = 0;
    while (still < 12 && performance.now() < end) {
      await frame();
      const now = where();
      still = now === last && !moving().length ? still + 1 : 0;
      last = now;
    }
  });
}
