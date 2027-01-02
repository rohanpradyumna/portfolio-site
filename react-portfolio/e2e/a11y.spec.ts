import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, goToStep, next, openCouncil, openHome, stepName, tabKey, test } from './support';
import { settle, VIEWS } from './views';

test.describe('automated checks (WCAG 2.2 A and AA)', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });
  for (const view of VIEWS) {
    test(view.name, async ({ page }) => {
      await view.open(page);
      await settle(page);
      const axe = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']);
      if (view.within) axe.include(view.within);
      const { violations } = await axe.analyze();
      const words = violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} (${n.failureSummary?.split('\n')[1]?.trim()})`));
      expect(words).toEqual([]);
    });
  }
});

/** What has the keyboard, by the name a screen reader would say, and whether you can see that it does. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const s = getComputedStyle(el);
    const name = (el.getAttribute('aria-label') ?? el.innerText).trim().replace(/\s+/g, ' ');
    return { name, ring: (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none' };
  });

test.describe('by keyboard', () => {
  test('the homepage is reachable in a sensible order, and shows where you are', async ({ page, browserName }) => {
    await openHome(page);
    await next(page).tap();
    await expect(stepName(page)).toHaveText(['A few hats']);
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.reload();
    await openHome(page);
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press(tabKey(browserName));
      const { name, ring } = await focused(page);
      seen.push(name);
      expect.soft(ring, `"${name}" shows that it has focus`).toBe(true);
    }
    // The work comes first, then the page from top to bottom.
    expect(seen).toEqual(['Experience', 'Projects', 'Menu', 'Try one on', '← back', 'next →']);
  });

  test('the arrow keys change step', async ({ page }) => {
    await openHome(page);
    await page.keyboard.press('ArrowRight');
    await expect(stepName(page)).toHaveText(['A few hats']);
    await page.keyboard.press('ArrowLeft');
    await expect(stepName(page)).toHaveText(['Yo, I’m Rohan']);
  });

  test('going back to the first step keeps the keyboard on the page', async ({ page }) => {
    await openHome(page);
    await next(page).tap();
    await page.getByRole('button', { name: /^back/ }).focus();
    await page.keyboard.press('Enter');
    await expect(stepName(page)).toHaveText(['Yo, I’m Rohan']);
    await expect(next(page)).toBeFocused();
  });

  for (const { step, opener, dialog } of [
    { step: 'Yo, I’m Rohan', opener: 'Menu', dialog: 'Menu' },
    { step: 'Yo, I’m Rohan', opener: 'My story', dialog: 'My story' },
    { step: 'A few hats', opener: 'Try one on', dialog: 'What you get' },
    { step: 'Good espresso', opener: 'Brew one', dialog: 'How an espresso is made' },
  ]) {
    test(`${dialog}: focus goes in, stays in, and comes back`, async ({ page, browserName }) => {
      await openHome(page);
      await goToStep(page, step);
      const button = page.getByRole('button', { name: opener });
      await button.focus();
      await page.keyboard.press('Enter');
      const open = page.getByRole('dialog', { name: dialog });
      await expect(open).toBeVisible({ timeout: 20_000 });
      const inside = () => open.evaluate((el) => el.contains(document.activeElement));
      await expect.poll(inside).toBe(true);
      const places = new Set<string>();
      for (let i = 0; i < 24; i++) {
        await page.keyboard.press(tabKey(browserName, i > 18));
        expect(await inside(), `after ${i + 1} tabs`).toBe(true);
        places.add((await focused(page)).name);
      }
      expect(places.size).toBeGreaterThan(2);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(button).toBeFocused();
    });
  }

  test('The Council can be asked, stopped and read without touching the screen', async ({ page, council, browserName }) => {
    let answer = () => {};
    council.reply(
      [
        { type: 'session', threadToken: 'pretend', exchangesLeft: 1, visitorLeft: 3, resetAt: null },
        { type: 'turn_start', turnId: 'a', role: 'seat', seatId: 'stoic' },
        { type: 'delta', turnId: 'a', text: 'Start with what is yours.' },
        { type: 'turn_end', turnId: 'a' },
        { type: 'done' },
      ],
      { hold: new Promise<void>((r) => (answer = r)) }
    );
    await openCouncil(page);
    await page.getByRole('button', { name: /^Stoic lens, with/ }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('button', { name: /^Pragmatist lens, with/ })).toBeFocused();
    await page.getByLabel('Your question').focus();
    await page.keyboard.type('Where do I start?');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Stop' })).toBeFocused();
    answer();
    await expect(page.getByText('Start with what is yours.')).toBeVisible();
    await page.keyboard.press(tabKey(browserName));
    expect((await focused(page)).name).not.toBe('');
  });
});

test.describe('spoken changes', () => {
  test('a new step is announced', async ({ page }) => {
    await openHome(page);
    await next(page).tap();
    await expect(page.locator('[aria-live="polite"]').filter({ hasText: 'A few hats. Pick one. See what you get.' })).toBeAttached();
  });
});

test.describe('with reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('steps fade instead of sliding', async ({ page }) => {
    await openHome(page);
    // Watches every frame of the change for anything that moves or turns.
    const moved = page.evaluate(
      () =>
        new Promise<string[]>((done) => {
          const seen = new Set<string>();
          const end = performance.now() + 700;
          const look = () => {
            for (const el of document.querySelectorAll('[data-step]')) {
              const t = getComputedStyle(el).transform;
              if (t !== 'none' && t !== 'matrix(1, 0, 0, 1, 0, 0)') seen.add(t);
            }
            if (performance.now() < end) requestAnimationFrame(look);
            else done([...seen]);
          };
          look();
        })
    );
    await next(page).tap();
    expect(await moved).toEqual([]);
    await expect(stepName(page)).toHaveText(['A few hats']);
  });

  test('the espresso film becomes stills, and still gets to the end', async ({ page }) => {
    await page.goto('/#brew');
    const film = page.getByRole('dialog', { name: 'How an espresso is made' });
    await expect(film.getByRole('heading', { level: 3, name: 'One bean' })).toBeVisible({ timeout: 20_000 });
    await expect(film.getByRole('button', { name: /^(Play|Pause)$/ })).toHaveCount(0);
    for (let i = 0; i < 11; i++) await film.getByRole('button', { name: 'Next step' }).tap();
    await expect(film.getByRole('blockquote')).toBeVisible();
  });

  test('the topic machine lands without spinning', async ({ page }) => {
    await page.goto('/wheel');
    await page.getByRole('button', { name: 'Pull' }).tap();
    await expect(page.getByRole('article')).toBeVisible({ timeout: 1000 });
  });
});
