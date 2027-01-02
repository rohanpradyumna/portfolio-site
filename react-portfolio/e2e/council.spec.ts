import { STARTERS } from '@/data/council/starters';
import type { CouncilEvent } from '@/lib/council/contract';
import { expect, openCouncil, swipe, test } from './support';

/* Every reply here is made up in the browser. Nothing reaches an AI model. */

const QUESTION = 'Should I move back home?';
const TWO_REPLIES: CouncilEvent[] = [
  { type: 'session', threadToken: 'pretend', exchangesLeft: 1, visitorLeft: 3, resetAt: null },
  { type: 'routing', seatIds: ['stoic', 'absurdist'], reason: 'Duty, and doubt.' },
  { type: 'turn_start', turnId: 'a', role: 'seat', seatId: 'stoic' },
  { type: 'delta', turnId: 'a', text: 'Home is a place. ' },
  { type: 'delta', turnId: 'a', text: 'Your duty travels with you.' },
  { type: 'turn_end', turnId: 'a' },
  { type: 'turn_start', turnId: 'b', role: 'seat', seatId: 'absurdist' },
  { type: 'delta', turnId: 'b', text: 'Nobody will hand you the reason. Go anyway.' },
  { type: 'turn_end', turnId: 'b' },
  { type: 'follow_up', question: 'Who is waiting for you there?' },
  { type: 'done' },
];
const failure = (code: Extract<CouncilEvent, { type: 'error' }>['code'], retryable: boolean, more = {}): CouncilEvent[] => [
  { type: 'error', code, message: 'pretend', retryable, ...more },
];
const LATER = () => new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();

test.describe('asking', () => {
  test('a question gets its replies, and one back', async ({ page, council }) => {
    council.reply(TWO_REPLIES);
    await openCouncil(page);
    await expect(page.getByText('4 live questions left today')).toBeVisible();
    await page.getByLabel('Your question').fill(QUESTION);
    await page.getByRole('button', { name: 'Ask the council' }).tap();
    await expect(page.getByRole('heading', { name: QUESTION })).toBeVisible();
    await expect(page.getByText('Home is a place. Your duty travels with you.')).toBeVisible();
    await expect(page.getByText('Nobody will hand you the reason. Go anyway.')).toBeVisible();
    await expect(page.getByText('Who is waiting for you there?')).toBeVisible();
    await expect(page.getByText('1 exchange left')).toBeVisible();
    expect(council.asked).toEqual([expect.objectContaining({ action: 'open', question: QUESTION })]);
  });

  test('tapping a seat asks only that one', async ({ page, council }) => {
    council.reply(TWO_REPLIES);
    await openCouncil(page);
    await page.getByRole('button', { name: /^Stoic lens, with/ }).tap();
    await expect(page.getByText('Which part of this is up to you, and what would a good person do with it?')).toBeVisible();
    await page.getByLabel('Your question').fill(QUESTION);
    await page.getByRole('button', { name: 'Ask the Stoic lens' }).tap();
    await expect(page.getByText('Home is a place.')).toBeVisible();
    expect(council.asked[0].seatIds).toEqual(['stoic']);
  });

  test('an open seat card swipes to the next seat', async ({ page }) => {
    await openCouncil(page);
    await page.getByRole('button', { name: /^Stoic lens, with/ }).tap();
    const card = page.getByText('Sort what’s yours to decide from what isn’t.').last();
    await card.scrollIntoViewIfNeeded();
    // Past halfway, so it turns at any speed. A short swipe only does when it is quick.
    await swipe(page, card, { x: -260 }, 8, 0.9);
    // A finger pages the cards. A mouse keeps its text selection, and WebKit only has a mouse here.
    const moved = test.info().project.name === 'phone-chromium';
    await expect(page.getByRole('button', { name: moved ? 'Ask the Pragmatist lens' : 'Ask the Stoic lens' })).toBeVisible();
  });

  test('an empty question is refused kindly, and not sent', async ({ page, council }) => {
    await openCouncil(page);
    await page.getByRole('button', { name: 'Ask the council' }).tap();
    await expect(page.getByText('Give them something to chew on first.').first()).toBeVisible();
    expect(council.asked).toEqual([]);
  });

  test('pushing back uses the last exchange, then offers a fresh start', async ({ page, council }) => {
    council.reply(TWO_REPLIES);
    await openCouncil(page);
    await page.getByLabel('Your question').fill(QUESTION);
    await page.getByRole('button', { name: 'Ask the council' }).tap();
    await page.getByRole('button', { name: /^Push back/ }).tap();
    await page.getByRole('group', { name: 'Which seat?' }).or(page.getByLabel('Which seat?')).getByRole('button', { name: /Stoic/ }).tap();
    council.reply([
      { type: 'session', threadToken: 'pretend', exchangesLeft: 0, visitorLeft: 2, resetAt: null },
      { type: 'turn_start', turnId: 'c', role: 'seat', seatId: 'stoic', replyToSeatId: 'stoic' },
      { type: 'delta', turnId: 'c', text: 'Fair. Then start with the phone call.' },
      { type: 'turn_end', turnId: 'c' },
      { type: 'done' },
    ]);
    await page.getByLabel(/What doesn’t sit right/).fill('Duty to whom?');
    await page.getByRole('button', { name: 'Send it' }).tap();
    await expect(page.getByText('Fair. Then start with the phone call.')).toBeVisible();
    expect(council.asked[1]).toMatchObject({ action: 'push_back', seatIds: ['stoic'], text: 'Duty to whom?' });
    await page.getByRole('button', { name: 'Ask something new' }).tap();
    await expect(page.getByLabel('Your question')).toHaveValue('');
  });

  test('a new question warns before throwing the conversation away', async ({ page, council }) => {
    council.reply(TWO_REPLIES);
    await openCouncil(page);
    await page.getByLabel('Your question').fill(QUESTION);
    await page.getByRole('button', { name: 'Ask the council' }).tap();
    await expect(page.getByText('Who is waiting for you there?')).toBeVisible();
    await page.getByRole('button', { name: 'New question' }).tap();
    const sure = page.getByRole('alertdialog', { name: 'Start a new question?' });
    await sure.getByRole('button', { name: 'Keep reading' }).tap();
    await expect(page.getByText('Who is waiting for you there?')).toBeVisible();
    await page.getByRole('button', { name: 'New question' }).tap();
    await sure.getByRole('button', { name: 'Start fresh' }).tap();
    await expect(page.getByLabel('Your question')).toBeVisible();
    await expect(page.getByText('Who is waiting for you there?')).toBeHidden();
  });

  test('a half-typed question survives a trip to another page', async ({ page }) => {
    await openCouncil(page);
    await page.getByLabel('Your question').fill(QUESTION);
    await page.getByRole('link', { name: 'rohan, back home' }).tap();
    await expect(page).toHaveURL(/\/$/);
    await page.goBack();
    await expect(page.getByLabel('Your question')).toHaveValue(QUESTION);
  });
});

test.describe('slow replies', () => {
  test('says who is being asked while it waits, and Stop gives the page back', async ({ page, council }) => {
    council.reply(TWO_REPLIES, { hold: new Promise(() => {}) });
    await openCouncil(page);
    await page.getByLabel('Your question').fill(QUESTION);
    await page.getByRole('button', { name: 'Ask the council' }).tap();
    await expect(page.getByText('The council is deciding who should take this.').first()).toBeVisible();
    await page.getByRole('button', { name: 'Stop' }).tap();
    await expect(page.getByRole('button', { name: 'Stop' })).toBeHidden();
    await expect(page.getByText(QUESTION).or(page.getByLabel('Your question')).first()).toBeVisible();
  });

  test('gives up after twenty seconds, and the question is still there', async ({ page, council }) => {
    await page.clock.install();
    council.reply(TWO_REPLIES, { hold: new Promise(() => {}) });
    await openCouncil(page);
    await page.getByLabel('Your question').fill(QUESTION);
    await page.getByRole('button', { name: 'Ask the council' }).tap();
    await expect(page.getByText('The council is deciding who should take this.').first()).toBeVisible();
    await page.clock.fastForward(21_000);
    await expect(page.getByRole('alert').filter({ hasText: 'That took too long. Your question is still here.' })).toBeVisible();
    await expect(page.getByLabel('Your question').or(page.getByRole('heading', { name: QUESTION })).first()).toBeVisible();
  });
});

test.describe('when it goes wrong', () => {
  test('a failed reply explains itself, and Try again works', async ({ page, council, expectProblem }) => {
    expectProblem(/^502.*\/api\/council/);
    council.reply(failure('provider_error', true), { http: 502 });
    await openCouncil(page);
    await page.getByLabel('Your question').fill(QUESTION);
    await page.getByRole('button', { name: 'Ask the council' }).tap();
    await expect(page.getByText('The council lost its train of thought. Your question is still here.')).toBeVisible();
    council.reply(TWO_REPLIES);
    await page.getByRole('button', { name: 'Try again' }).tap();
    await expect(page.getByText('Home is a place.')).toBeVisible();
    expect(council.asked.map((a) => a.question)).toEqual([QUESTION, QUESTION]);
  });

  test('a reply that dies halfway keeps what was already said', async ({ page, council }) => {
    council.reply([...TWO_REPLIES.slice(0, 8), ...failure('provider_error', false, { exchangesLeft: 1, visitorLeft: 3 })]);
    await openCouncil(page);
    await page.getByLabel('Your question').fill(QUESTION);
    await page.getByRole('button', { name: 'Ask the council' }).tap();
    await expect(page.getByText('Home is a place. Your duty travels with you.')).toBeVisible();
    await expect(page.getByText('The council lost its train of thought.')).toBeVisible();
  });

  test('says so when the phone is offline', async ({ page, context, council }) => {
    council.reply(TWO_REPLIES);
    await openCouncil(page);
    await page.getByLabel('Your question').fill(QUESTION);
    await context.unroute('**/api/council');
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Ask the council' }).tap();
    await expect(page.getByText('You seem to be offline. Your question is still here.')).toBeVisible();
  });
});

test.describe('limits', () => {
  test('the day’s last question used up: says when it is back, and sends nothing', async ({ page, council }) => {
    council.status({ visitorLeft: 0, resetAt: LATER() });
    await openCouncil(page);
    await expect(page.getByText(/That’s your live questions for today\. The starters are still open\. Back at /)).toBeVisible();
    await page.getByLabel('Your question').fill(QUESTION);
    // Forced, because it is marked disabled. A thumb can still press it.
    await page.getByRole('button', { name: 'Ask the council' }).tap({ force: true });
    expect(council.asked).toEqual([]);
    await expect(page.getByLabel('Your question')).toHaveValue(QUESTION);
  });

  test('the limit reached mid-way is explained', async ({ page, council, expectProblem }) => {
    expectProblem(/^429.*\/api\/council/);
    council.reply(failure('visitor_limit', false, { resetAt: LATER(), visitorLeft: 0 }), { http: 429 });
    await openCouncil(page);
    await expect(page.getByText('4 live questions left today')).toBeVisible();
    council.status({ visitorLeft: 0, resetAt: LATER() });
    await page.getByLabel('Your question').fill(QUESTION);
    await page.getByRole('button', { name: 'Ask the council' }).tap();
    await expect(page.getByText(/That’s your live questions for today\. The starters are still open\. Back at /)).toBeVisible();
    await expect(page.getByLabel('Your question')).toHaveValue(QUESTION);
  });

  for (const [offReason, words] of [
    ['budget_exhausted', /The council has talked itself out for today/],
    ['live_disabled', /Live replies are off right now/],
  ] as const) {
    test(`${offReason}: says so, and a starter still plays without asking the AI`, async ({ page, council }) => {
      council.status({ live: false, offReason });
      await openCouncil(page);
      await expect(page.getByText(words)).toBeVisible();
      const starter = STARTERS[0];
      await page.getByRole('button', { name: starter.question }).tap();
      // The scripted replies arrive at reading pace.
      await expect(page.getByText(starter.opening.followUpQuestion!)).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText('Written in advance. No AI call.').first()).toBeVisible();
      expect(council.asked).toEqual([]);
    });
  }
});

test.describe('the first visit', () => {
  const intro = 'Meet the council';

  test('meets all six, ends at the question, and is not repeated', async ({ page }) => {
    await page.goto('/council');
    const dialog = page.getByRole('dialog', { name: intro });
    await expect(dialog).toBeVisible();
    const begin = dialog.getByRole('button', { name: 'Ask something' });
    for (let step = 0; step < 8; step++) {
      await expect(dialog).toHaveAttribute('data-step', String(step));
      const cue = dialog.getByRole('button', { name: /or press to continue/ });
      const label = await cue.innerText();
      // tap() scrolls a button into view first, and here scrolling is what turns the pages.
      const box = (await cue.boundingBox())!;
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      if (step < 7) await expect(cue).not.toHaveText(label, { useInnerText: true });
    }
    await expect(begin).toBeVisible();
    // The last button ignores a hurried press, so that tapping along doesn't end the intro early.
    await expect(async () => {
      if (await begin.isVisible()) await begin.tap({ timeout: 1000 });
      await expect(dialog).toBeHidden({ timeout: 1000 });
    }).toPass();
    await expect(page.getByLabel('Your question')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: /^Stoic lens, with/ })).toBeVisible();
    await expect(dialog).toBeHidden();
  });

  test('can be skipped, and met again later', async ({ page }) => {
    await page.goto('/council');
    const dialog = page.getByRole('dialog', { name: intro });
    await dialog.getByRole('button', { name: 'Skip' }).tap();
    await expect(dialog).toBeHidden();
    await page.getByRole('button', { name: 'Meet the council again' }).tap();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Skip' }).tap();
    await expect(dialog).toBeHidden();
  });
});

test('the privacy page opens beside the question, and leads back', async ({ page }) => {
  await openCouncil(page);
  const opened = page.waitForEvent('popup');
  await page.getByRole('link', { name: /What happens to what you type/ }).first().tap();
  const privacy = await opened;
  await expect(privacy.getByRole('heading', { level: 1, name: 'What happens to what you type' })).toBeVisible();
  await privacy.getByRole('link', { name: 'Back to the council' }).tap();
  await expect(privacy).toHaveURL(/\/council$/);
});
