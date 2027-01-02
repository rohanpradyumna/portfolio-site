import { HAT_LIST } from '@/data/hats';
import { expect, goToStep, openHome, swipe, test } from './support';
import type { Page } from '@playwright/test';

test.describe('the hat rack', () => {
  const openHats = async (page: Page) => {
    await openHome(page);
    await goToStep(page, 'A few hats');
    await page.getByRole('button', { name: 'Try one on' }).tap();
    await expect(page.getByRole('dialog', { name: 'What you get' })).toBeVisible();
  };

  test('tapping each hat puts it on and says what you get', async ({ page }) => {
    await openHats(page);
    for (const hat of HAT_LIST) {
      const worn = page.getByRole('button', { name: `Take off the ${hat.label} hat` });
      // The rack opens with one already on his head.
      if (!(await worn.isVisible())) await page.getByRole('button', { name: `Wear the ${hat.label} hat` }).tap();
      await expect(worn).toBeVisible();
      await expect(page.getByRole('heading', { level: 2, name: hat.label, exact: true })).toBeVisible();
      await expect(page.getByRole('link', { name: hat.proof.label })).toBeVisible();
    }
  });

  test('a hat can be dragged onto his head', async ({ page }) => {
    await openHats(page);
    const hat = page.getByRole('button', { name: 'Wear the Founder hat' });
    const head = page.locator('[class*="figure"]').first();
    const from = (await hat.boundingBox())!;
    const to = (await head.boundingBox())!;
    await swipe(page, hat, { x: to.x + to.width / 2 - from.x - from.width / 2, y: to.y + to.height * 0.3 - from.y - from.height / 2 }, 16);
    await expect(page.getByRole('button', { name: 'Take off the Founder hat' })).toBeVisible();
  });

  test('a receipt leads to the job that proves it', async ({ page }) => {
    await openHats(page);
    await page.getByRole('button', { name: 'Wear the AI hat' }).tap();
    await page.getByRole('link', { name: 'see Voicebots & IVRs' }).tap();
    await expect(page).toHaveURL(/\/experience#nsp$/);
    await expect(page.locator('#nsp').getByRole('heading', { level: 2 })).toBeInViewport();
  });

  test('the Consulting hat leads to the consulting page', async ({ page }) => {
    await openHats(page);
    await page.getByRole('button', { name: 'Wear the Consulting hat' }).tap();
    await page.getByRole('link', { name: 'see how I can help' }).tap();
    await expect(page.getByRole('heading', { level: 1, name: 'Work with me' })).toBeVisible();
  });

  test('the mark at the top goes back to the same step', async ({ page }) => {
    await openHats(page);
    await page.getByRole('button', { name: 'rohan, back home' }).tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('2 of 7')).toBeVisible();
  });
});

test.describe('the espresso film', () => {
  const film = (page: Page) => page.getByRole('dialog', { name: 'How an espresso is made' });
  const ready = (page: Page) => expect(film(page).getByRole('heading', { level: 3 })).toBeVisible({ timeout: 20_000 });
  const step = (page: Page) => film(page).getByRole('button', { name: 'Next step' });

  test('plays, pauses, and the steps move through it to the quote', async ({ page }) => {
    await openHome(page);
    await goToStep(page, 'Good espresso');
    await page.getByRole('button', { name: 'Brew one' }).tap();
    await ready(page);
    await film(page).getByRole('button', { name: 'Pause' }).tap();
    await expect(film(page).getByRole('button', { name: 'Play', exact: true })).toBeVisible();
    for (const title of ['Eighteen grams', 'Ground fine', 'Stirred']) {
      await step(page).tap();
      await expect(film(page).getByRole('heading', { level: 3, name: title })).toBeVisible();
    }
    await film(page).getByRole('button', { name: 'Previous step' }).tap();
    await expect(film(page).getByRole('heading', { level: 3, name: 'Ground fine' })).toBeVisible();
    for (let i = 0; i < 9; i++) await step(page).tap();
    await film(page).getByRole('button', { name: 'Play', exact: true }).tap();
    await expect(film(page).getByRole('blockquote')).toBeVisible();
    await film(page).getByRole('button', { name: 'Back home', exact: true }).tap();
    await expect(film(page)).toHaveCount(0);
    await expect(page.getByText('3 of 7')).toBeVisible();
  });

  test('the visitor can pull the shot, and the ending is about theirs', async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/#brew');
    await ready(page);
    for (let i = 0; i < 5; i++) await step(page).tap();

    const scene = film(page).locator('canvas');
    await expect(film(page).getByText('Drag down to tamp')).toBeVisible({ timeout: 15_000 });
    await swipe(page, scene, { y: 300 }, 20);
    await expect(film(page).getByText('Drag down to tamp')).toBeHidden();

    await step(page).tap();
    await step(page).tap();
    await step(page).tap();
    await expect(film(page).getByText('Drag up to 3 bar')).toBeVisible({ timeout: 15_000 });
    const paddle = film(page).getByRole('slider', { name: 'Paddle, in bar' });
    await paddle.focus();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    // Stopped as soon as the button is there, which is always too early.
    await film(page).getByRole('button', { name: 'stop', exact: true }).tap();
    // Straight on to the result, before the last drips have fallen.
    await step(page).tap();
    await step(page).tap();
    await expect(film(page).getByText('kg tamp')).toBeVisible();
    await expect(film(page).getByRole('heading', { level: 3 })).toHaveText(/Too much, too soon|A little short/);
    await expect(film(page).getByRole('button', { name: 'brew again' })).toBeVisible({ timeout: 10_000 });
    await film(page).getByRole('button', { name: 'brew again' }).tap();
    await expect(film(page).getByRole('heading', { level: 3, name: 'One bean' })).toBeVisible();
  });

  test('the Projects page can start it, and Back returns there', async ({ page }) => {
    await page.goto('/projects');
    await page.getByRole('link', { name: /^Brew one ?: Bean to cup/ }).tap();
    await ready(page);
    await expect(page).toHaveURL(/\/$/);
    await film(page).getByRole('button', { name: 'Close' }).tap();
    await expect(film(page)).toHaveCount(0);
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
  });
});
