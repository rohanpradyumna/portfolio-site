import { CARDS } from '@/data/cards';
import { CONSULTING, LINKS } from '@/data/links';
import { back, expect, goToStep, MENU, next, openHome, openMenu, stepName, swipe, test } from './support';

const endsWith = (path: string) => new RegExp(`${path.replace('.', '\\.')}$`);

const STEPS = [
  { name: 'Yo, I’m Rohan', actions: ['My story'] },
  { name: 'A few hats', actions: ['Try one on'] },
  { name: 'Good espresso', actions: ['Brew one'] },
  { name: 'The Council', actions: ['Ask them'] },
  { name: 'Rabbit holes', actions: ['Find one'] },
  { name: 'Writing', actions: ['Read'] },
  { name: 'Say hi', actions: ['Email me', 'LinkedIn'] },
];

test.describe('the seven steps', () => {
  test('next walks through all seven, then starts over', { tag: '@smoke' }, async ({ page }) => {
    await openHome(page);
    await expect(back(page)).toBeHidden();
    for (const [i, step] of STEPS.entries()) {
      await expect(stepName(page)).toHaveText([step.name]);
      await expect(page.getByText(`${i + 1} of 7`)).toBeVisible();
      for (const action of step.actions) await expect(page.locator('[data-step]').getByText(action, { exact: true })).toBeVisible();
      await next(page).tap();
    }
    await expect(stepName(page)).toHaveText([STEPS[0].name]);
  });

  test('back goes one step back, and stops at the first', async ({ page }) => {
    await openHome(page);
    await goToStep(page, 'Good espresso');
    await back(page).tap();
    await expect(stepName(page)).toHaveText(['A few hats']);
    await back(page).tap();
    await expect(stepName(page)).toHaveText(['Yo, I’m Rohan']);
    await expect(back(page)).toBeHidden();
  });

  test('a swipe changes step in both directions, and opens nothing', async ({ page }) => {
    await openHome(page);
    await goToStep(page, 'A few hats');
    const card = page.locator('[data-step]');
    await swipe(page, card, { x: -140 });
    await expect(stepName(page)).toHaveText(['Good espresso']);
    await swipe(page, card, { x: 140 });
    await expect(stepName(page)).toHaveText(['A few hats']);
    await expect(page.locator('[aria-modal="true"]')).toHaveCount(0);
  });

  test('a small nudge stays on the step', async ({ page }) => {
    await openHome(page);
    // Slow and short: neither far enough nor fast enough to be a swipe.
    await swipe(page, page.locator('[data-step]'), { x: -30 }, 30);
    await expect(page.getByText('1 of 7')).toBeVisible();
    await expect(stepName(page)).toHaveText(['Yo, I’m Rohan']);
  });

  test('pressing next quickly never skips or sticks', async ({ page }) => {
    await openHome(page);
    for (let i = 0; i < 5; i++) await next(page).tap();
    await expect(stepName(page)).toHaveText([STEPS[5].name]);
    await expect(page.getByText('6 of 7')).toBeVisible();
  });

  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    test.describe(`with motion: ${reducedMotion}`, () => {
      test.use({ contextOptions: { reducedMotion } });

      // The first step used to come back invisible, or not at all, if the others were still on their way out.
      for (const { way, presses, pause } of [
        { way: 'two on and two back', presses: 'nnbb', pause: 250 },
        { way: 'two on and two back, in a hurry', presses: 'nnbb', pause: 120 },
        { way: 'all the way round', presses: 'nnnnnnn', pause: 100 },
      ]) {
        test(`the first step is there after ${way}`, async ({ page }) => {
          await openHome(page);
          // Pressed from inside the page, where the pace is exact.
          await page.evaluate(
            async ([presses, pause]) => {
              for (const press of presses) {
                const words = press === 'n' ? /^(next|start over)/ : /back$/;
                [...document.querySelectorAll('button')].find((b) => words.test(b.innerText.trim()))!.click();
                await new Promise((r) => setTimeout(r, pause));
              }
            },
            [presses, pause] as const
          );
          await expect(stepName(page)).toHaveText([STEPS[0].name]);
          await expect(page.locator('[data-step]')).toHaveCSS('opacity', '1');
          await expect(stepName(page)).toBeInViewport({ ratio: 1 });
          await page.getByRole('button', { name: 'My story' }).tap();
          await expect(page.getByRole('dialog', { name: 'My story' })).toBeVisible();
        });
      }
    });
  }
});

test.describe('the way to the work', () => {
  test('Experience and Projects can be tapped from every step', async ({ page }) => {
    await openHome(page);
    for (const step of STEPS) {
      await expect(stepName(page)).toHaveText([step.name]);
      for (const door of ['Experience', 'Projects']) {
        const link = page.getByRole('navigation', { name: 'Work' }).getByRole('link', { name: door });
        await expect(link).toBeInViewport({ ratio: 1 });
        // A trial tap fails if anything is on top of it.
        await link.tap({ trial: true });
      }
      await next(page).tap();
    }
  });

  for (const door of ['Experience', 'Projects']) {
    test(`${door} opens its page`, async ({ page }) => {
      await openHome(page);
      await page.getByRole('navigation', { name: 'Work' }).getByRole('link', { name: door }).tap();
      await expect(page).toHaveURL(new RegExp(`/${door.toLowerCase()}$`));
      await expect(page.getByRole('heading', { level: 1, name: door })).toBeVisible();
    });
  }
});

test.describe('coming back', () => {
  for (const { step, action, path } of [
    { step: 'The Council', action: 'Ask them', path: LINKS.council },
    { step: 'Rabbit holes', action: 'Find one', path: LINKS.wheel },
    { step: 'Writing', action: 'Read', path: LINKS.writing },
    { step: 'Say hi', action: CONSULTING.label, path: CONSULTING.href },
  ]) {
    test(`Back from ${path} lands on the step it was opened from`, async ({ page }) => {
      await openHome(page);
      await goToStep(page, step);
      await page.getByRole('link', { name: action }).tap();
      await expect(page).toHaveURL(endsWith(path));
      await page.goBack();
      await expect(stepName(page)).toHaveText([step]);
    });
  }

  test('steps are not history: one Back leaves the site', async ({ page }) => {
    await page.goto('/council/privacy');
    await openHome(page);
    await goToStep(page, 'Good espresso');
    await page.goBack();
    await expect(page).toHaveURL(/\/council\/privacy$/);
  });
});

test.describe('the menu', () => {
  test('lists every place, and nothing else', { tag: '@smoke' }, async ({ page }) => {
    await openHome(page);
    const menu = await openMenu(page);
    await expect(menu.getByRole('listitem')).toHaveText(MENU.map((m) => m.name));
  });

  for (const { name, page: path } of MENU) {
    if (!path) continue;
    test(`${name} goes to ${path}`, async ({ page }) => {
      await openHome(page);
      const menu = await openMenu(page);
      await menu.getByRole('link', { name, exact: true }).tap();
      await expect(page).toHaveURL(endsWith(path));
      await expect(menu).toBeHidden();
    });
  }

  for (const { name, opens } of MENU) {
    if (!opens) continue;
    test(`${name} opens over the page, and Back closes it`, async ({ page }) => {
      await openHome(page);
      const menu = await openMenu(page);
      await menu.getByRole('button', { name, exact: true }).tap();
      await expect(page.getByRole('dialog', { name: opens })).toBeVisible({ timeout: 15_000 });
      await expect(menu).toBeHidden();
      await page.goBack();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(stepName(page)).toHaveText(['Yo, I’m Rohan']);
    });
  }

  test('Close shuts it and stays on the same step', async ({ page }) => {
    await openHome(page);
    await goToStep(page, 'A few hats');
    const menu = await openMenu(page);
    await menu.getByRole('button', { name: 'Close' }).tap();
    await expect(menu).toBeHidden();
    await expect(stepName(page)).toHaveText(['A few hats']);
  });
});

test.describe('My story', () => {
  test('tells everything the desktop cards say', async ({ page }) => {
    await openHome(page);
    await page.getByRole('button', { name: 'My story' }).tap();
    const story = page.getByRole('dialog', { name: 'My story' });
    for (const card of CARDS) {
      if (card.kind === 'bullets') {
        await expect(story.getByRole('heading', { name: card.title })).toBeVisible();
        for (const item of card.items) await expect(story.getByText(item)).toBeVisible();
      } else if ('body' in card) await expect(story.getByText(card.body)).toBeVisible();
    }
    await expect(story.getByRole('link', { name: 'Email me' })).toHaveAttribute('href', LINKS.email);
    await expect(story.getByRole('link', { name: 'LinkedIn' })).toHaveAttribute('href', LINKS.linkedin);
  });

  test('scrolls to its end, and Close stays in reach there', async ({ page }) => {
    await openHome(page);
    // The picture opens it too.
    await page.locator('[data-step="rohan"] > [aria-hidden]').tap();
    const story = page.getByRole('dialog', { name: 'My story' });
    await story.getByRole('link', { name: 'LinkedIn' }).scrollIntoViewIfNeeded();
    await expect(story.getByRole('link', { name: 'LinkedIn' })).toBeInViewport();
    await story.getByRole('button', { name: 'Close' }).tap();
    await expect(story).toBeHidden();
  });
});

test.describe('getting in touch', () => {
  test('Email and LinkedIn go to the right places', async ({ page, context }) => {
    await context.route('https://www.linkedin.com/**', (route) => route.fulfill({ body: 'linkedin' }));
    await openHome(page);
    await goToStep(page, 'Say hi');
    await expect(page.getByRole('link', { name: 'Email me' })).toHaveAttribute('href', LINKS.email);
    const opened = page.waitForEvent('popup');
    await page.locator('[data-step]').getByRole('link', { name: 'LinkedIn' }).tap();
    await expect(await opened).toHaveURL(LINKS.linkedin);
    await expect(stepName(page)).toHaveText(['Say hi']);
  });
});
