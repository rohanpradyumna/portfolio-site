import { test as base, expect, type Locator, type Page } from '@playwright/test';
import type { CouncilEvent, CouncilStatus } from '@/lib/council/contract';
import posts from '../public/posts/index.json';

export { expect };

/** Every page a visitor can reach, and the words that say it arrived. */
export const PAGES = [
  { path: '/', heading: 'Yo, I’m Rohan' },
  { path: '/experience', heading: 'Experience' },
  { path: '/projects', heading: 'Projects' },
  { path: '/consulting', heading: 'Work with me' },
  { path: '/council', heading: 'A few ways to see it.' },
  { path: '/council/privacy', heading: 'What happens to what you type' },
  { path: '/wheel', heading: 'Rabbit holes' },
  { path: '/blog.html', heading: 'writing' },
  ...posts.map((p) => ({ path: `/blog/${p.slug}`, heading: p.title })),
];

/**
 * The phone menu, in order: a page it goes to, something it opens over the
 * homepage, or an address elsewhere. Written out rather than read from
 * data/menu.ts, so that a place going missing there is noticed here.
 */
export const MENU: { name: string; page?: string; opens?: string; away?: string }[] = [
  { name: 'Experience', page: '/experience' },
  { name: 'Projects', page: '/projects' },
  { name: 'Consulting', page: '/consulting' },
  { name: 'My story', opens: 'My story' },
  { name: 'Hats', opens: 'What you get' },
  { name: 'Espresso', opens: 'How an espresso is made' },
  { name: 'The Council', page: '/council' },
  { name: 'Rabbit holes', page: '/wheel' },
  { name: 'Writing', page: '/blog.html' },
  { name: 'Email', away: 'mailto:' },
  { name: 'LinkedIn', away: 'https://www.linkedin.com/in/' },
  { name: 'GitHub', away: 'https://github.com/' },
];

/** One of each kind of page: every post is built the same way. */
export const PAGE_TYPES = PAGES.slice(0, PAGES.findIndex((p) => p.path.startsWith('/blog/')) + 1);

/* ---- The Council, always pretend ------------------------------------------- */

interface CouncilMock {
  status(next: Partial<CouncilStatus>): void;
  /** What the next question gets. Every question is remembered in `asked`. */
  reply(events: CouncilEvent[], options?: { http?: number; hold?: Promise<unknown> }): void;
  asked: { action: string; question: string; seatIds?: string[]; text?: string }[];
}

/** What Google Fonts sent this worker, so each file is only fetched once. */
const fonts = new Map<string, { contentType: string; body: Buffer }>();

interface Fixtures {
  /** WebKit has no mute switch, and these tests would play to whoever is at the desk. */
  hush: void;
  council: CouncilMock;
  /** Problems the page reported. Empty at the end, or the test fails. */
  problems: string[];
  /** Says a console error or failed request is the point of this test. */
  expectProblem: (pattern: RegExp) => void;
}

export const test = base.extend<Fixtures>({
  hush: [
    async ({ context }, provide) => {
      await context.addInitScript(() => {
        const real = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'destination')!.get!;
        const silent = new WeakMap<BaseAudioContext, GainNode>();
        Object.defineProperty(BaseAudioContext.prototype, 'destination', {
          get(this: BaseAudioContext) {
            let gain = silent.get(this);
            if (!gain) {
              gain = this.createGain();
              gain.gain.value = 0;
              gain.connect(real.call(this));
              silent.set(this, gain);
            }
            return gain;
          },
        });
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function () {
          this.muted = true;
          return play.call(this);
        };
      });
      await provide();
    },
    { auto: true },
  ],

  council: [
    async ({ context }, provide) => {
      let status: CouncilStatus = { live: true, visitorLeft: 4, resetAt: null };
      let next: { events: CouncilEvent[]; http: number; hold?: Promise<unknown> } | null = null;
      const asked: CouncilMock['asked'] = [];
      const surprises: string[] = [];
      // On the context, so it also covers pages opened in a new tab.
      await context.route('**/api/council', async (route) => {
        const request = route.request();
        if (request.method() === 'GET') return route.fulfill({ json: status });
        asked.push(request.postDataJSON());
        if (!next) {
          surprises.push(request.postData() ?? '');
          return route.abort();
        }
        const { events, http, hold } = next;
        await hold;
        const body = http === 200 ? events.map((e) => `${JSON.stringify(e)}\n`).join('') : JSON.stringify(events[0]);
        const contentType = http === 200 ? 'application/x-ndjson' : 'application/json';
        // The page may have pressed Stop, or left, while this was held.
        await route.fulfill({ status: http, contentType, body }).catch(() => {});
      });
      await provide({
        asked,
        status: (change) => void (status = { ...status, ...change }),
        reply: (events, { http = 200, hold } = {}) => void (next = { events, http, hold }),
      });
      expect(surprises, 'questions sent to The Council that no test asked for').toEqual([]);
    },
    { auto: true },
  ],

  expectProblem: async ({ problems }, provide) => {
    const allowed: RegExp[] = [];
    await provide((pattern) => void allowed.push(pattern));
    const rest = problems.filter((p) => !allowed.some((a) => a.test(p)));
    problems.splice(0, problems.length, ...rest);
  },

  problems: [
    async ({ context, baseURL }, provide) => {
      const problems: string[] = [];
      // Vercel serves these in production only. Blocked everywhere, so tests never count as visits.
      await context.route(/\/_vercel\/|\/insights\//, (route) =>
        route.fulfill({ contentType: 'text/javascript', body: '' })
      );
      // Writing is blank until Google Fonts answers, so a slow answer there would fail tests about
      // something else. They get the real fonts when it is quick, and fallback fonts when it isn't.
      await context.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, async (route) => {
        const url = route.request().url();
        if (!fonts.has(url)) {
          try {
            const got = await route.fetch({ timeout: 5_000 });
            if (got.ok()) fonts.set(url, { contentType: got.headers()['content-type'], body: await got.body() });
          } catch {
            // Too slow, or the test ended while it was on its way.
          }
        }
        const headers = { 'access-control-allow-origin': '*' };
        const font = fonts.get(url);
        // The page may have gone by the time the font arrives.
        await route.fulfill(font ? { ...font, headers } : { contentType: 'text/css', body: '', headers }).catch(() => {});
      });
      context.on('weberror', (e) => problems.push(`uncaught: ${e.error().message}`));
      context.on('console', (m) => {
        // The response below names the address that failed; this line doesn't.
        if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) problems.push(`console: ${m.text()}`);
      });
      context.on('response', (r) => {
        if (r.status() >= 400 && r.url().startsWith(baseURL!)) problems.push(`${r.status()}: ${r.url()}`);
      });
      await provide(problems);
      expect(problems, 'errors the page reported').toEqual([]);
    },
    { auto: true },
  ],
});

/* ---- Getting around ---------------------------------------------------------- */

/** The phone homepage has taken over from the server's HTML: its buttons work now. */
export async function openHome(page: Page, path = '/') {
  await page.goto(path);
  // Only React draws the clock.
  await expect(page.locator('.corner')).not.toContainText('--:--');
}

export const stepName = (page: Page) => page.locator('[data-step] h2');
export const next = (page: Page) => page.getByRole('button', { name: /^(next|start over)/ });
export const back = (page: Page) => page.getByRole('button', { name: /^back/ });

/** Press next until the named step is the only one on the page. */
export async function goToStep(page: Page, name: string) {
  for (let i = 0; i < 7 && (await stepName(page).last().innerText()) !== name; i++) {
    const before = await page.getByText(/^\d of 7$/).innerText();
    await next(page).tap();
    await expect(page.getByText(/^\d of 7$/)).not.toHaveText(before);
  }
  // As a list, because the step on its way out is still there for a moment.
  await expect(stepName(page)).toHaveText([name]);
}

/** The phone menu, from whichever page is open. */
export async function openMenu(page: Page) {
  await page.getByRole('button', { name: 'Menu' }).tap();
  const menu = page.getByRole('dialog', { name: 'Menu' });
  await expect(menu).toBeVisible();
  return menu;
}

/** Skips the first-visit intro, which has its own tests. */
export async function openCouncil(page: Page) {
  await page.addInitScript(() => localStorage.setItem('council:intro-seen', '1'));
  await page.goto('/council');
  await expect(page.getByRole('button', { name: /^Stoic lens, with/ })).toBeVisible();
}

/**
 * A finger dragging across the screen. Chromium gets real touch events. WebKit
 * has no way to send them from a test, so there it is a mouse drag, which runs
 * the same pointer handlers. `start` is how far across it the finger lands.
 */
export async function swipe(page: Page, on: Locator, by: { x?: number; y?: number }, steps = 8, start = 0.5) {
  // A rehearsed hover waits for it to stop moving, so the finger lands on it and not where it was.
  await on.hover({ trial: true });
  const box = (await on.boundingBox())!;
  const from = { x: box.x + box.width * start, y: box.y + box.height / 2 };
  const at = (i: number) => ({ x: from.x + ((by.x ?? 0) * i) / steps, y: from.y + ((by.y ?? 0) * i) / steps });
  const frame = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
  if (page.context().browser()?.browserType().name() === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let i = 1; i <= steps; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at(i)] });
      await frame();
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    return;
  }
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(at(i).x, at(i).y);
    await frame();
  }
  await page.mouse.up();
}

/** Tab, which in Safari only reaches links when Option is held. */
export const tabKey = (browserName: string, back = false) =>
  `${back ? 'Shift+' : ''}${browserName === 'webkit' ? 'Alt+' : ''}Tab`;

/** Every picture on the page that failed to arrive. Scrolls them in first, since some are lazy. */
export async function brokenImages(page: Page) {
  const images = page.locator('img:visible');
  for (let i = 0; i < (await images.count()); i++) await images.nth(i).scrollIntoViewIfNeeded();
  return images.evaluateAll(async (all) => {
    await Promise.all(
      (all as HTMLImageElement[]).map((img) => img.complete || new Promise((r) => (img.onload = img.onerror = r)))
    );
    return (all as HTMLImageElement[]).filter((img) => !img.naturalWidth).map((img) => img.src);
  });
}
