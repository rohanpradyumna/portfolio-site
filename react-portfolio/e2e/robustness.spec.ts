import { CONSULTING_COPY } from '@/data/consulting';
import { ROLES } from '@/data/experience';
import { EMAIL } from '@/data/links';
import { PROJECTS } from '@/data/projects';
import { expect, goToStep, next, openHome, PAGES, test } from './support';
import posts from '../public/posts/index.json';

test.describe('on a slow connection', () => {
  test('the homepage can be read, and its doors opened, before any script arrives', async ({ page }) => {
    await page.route('**/_next/static/**/*.js', () => {});
    await page.goto('/', { waitUntil: 'commit' });
    await expect(page.getByRole('heading', { name: 'Yo, I’m Rohan' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'My story' })).toBeVisible();
    await page.getByRole('navigation', { name: 'Work' }).getByRole('link', { name: 'Experience' }).tap();
    await expect(page.getByRole('heading', { level: 1, name: 'Experience' })).toBeVisible();
  });

  test('the coffee machine says it is warming up, and waits its turn', async ({ page }) => {
    await openHome(page);
    await goToStep(page, 'Good espresso');
    let arrive = () => {};
    const slow = new Promise<void>((r) => (arrive = r));
    await page.route('**/_next/static/**/*.js', async (route) => {
      await slow;
      await route.continue();
    });
    await page.getByRole('button', { name: 'Brew one' }).tap();
    await expect(page.getByRole('button', { name: 'Warming up…' })).toBeVisible();
    // They got bored and opened something else. The film must not barge in on it.
    await page.getByRole('button', { name: 'Menu' }).tap();
    await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'My story' }).tap();
    arrive();
    await expect(page.getByRole('dialog', { name: 'My story' })).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).tap();
    await expect(page.getByRole('button', { name: 'Brew one' })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('the list of posts says it is loading, and owns up when it can’t', async ({ page, expectProblem }) => {
    expectProblem(/posts\/index\.json|Error loading posts/);
    let fail = () => {};
    const slow = new Promise<void>((r) => (fail = r));
    await page.route('**/posts/index.json', async (route) => {
      await slow;
      await route.fulfill({ status: 500, body: '' });
    });
    await page.goto('/blog.html');
    await expect(page.getByText('loading posts...')).toBeVisible();
    fail();
    await expect(page.getByText('failed to load posts')).toBeVisible();
  });
});

test.describe('when the film can’t play', () => {
  const quote = 'your daily brew';

  test('a lost connection gets the quote instead', async ({ page, expectProblem }) => {
    expectProblem(/Load failed|Failed to fetch|Failed to load|ChunkLoadError|error loading/i);
    await openHome(page);
    await goToStep(page, 'Good espresso');
    await page.route('**/_next/static/**/*.js', (route) => route.abort());
    await page.getByRole('button', { name: 'Brew one' }).tap();
    await expect(page.getByRole('dialog', { name: quote })).toBeVisible();
    await page.getByRole('button', { name: 'Close modal' }).tap();
    await expect(page.getByText('3 of 7')).toBeVisible();
  });

  test('a phone without 3D gets the quote instead', async ({ page, expectProblem }) => {
    expectProblem(/WebGL|espresso film/i);
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
        return kind.startsWith('webgl') ? null : (real as (...a: unknown[]) => unknown).call(this, kind, ...rest);
      } as typeof real;
    });
    await page.goto('/#brew');
    await expect(page.getByRole('dialog', { name: quote })).toBeVisible({ timeout: 20_000 });
  });
});

test.describe('with JavaScript off', () => {
  test.use({ javaScriptEnabled: false });

  test('the homepage says who he is and leads to the work', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Yo, I’m Rohan' })).toBeVisible();
    await expect(page.locator('[data-step]').getByText('An AI product manager.')).toBeVisible();
    await page.getByRole('navigation', { name: 'Work' }).getByRole('link', { name: 'Projects' }).tap();
    await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
  });

  test('Experience, Projects and every post can be read in full', async ({ page }) => {
    await page.goto('/experience');
    for (const role of ROLES) await expect(page.getByText(role.brief.result)).toBeVisible();
    await page.goto('/projects');
    for (const project of PROJECTS) await expect(page.getByText(project.description)).toBeVisible();
    for (const post of posts) {
      await page.goto(`/blog/${post.slug}`);
      await expect(page.getByRole('heading', { level: 1, name: post.title })).toBeVisible();
      await expect(page.locator('.postBody > p').first()).toBeVisible();
    }
  });

  test('the consulting page can be read, and the address is there to write down', async ({ page }) => {
    await page.goto('/consulting');
    for (const help of CONSULTING_COPY.helps) await expect(page.getByText(help)).toBeVisible();
    await expect(page.getByText(EMAIL)).toBeVisible();
  });

  test('the privacy page can be read', async ({ page }) => {
    await page.goto('/council/privacy');
    await expect(page.getByText('This site does not store your conversation.')).toBeVisible();
  });
});

test.describe('addresses', () => {
  for (const path of ['/no-such-page', '/blog/no-such-post', '/council-intro', '/council-promo', '/council-portraits', '/hats-portraits']) {
    test(`${path} is a 404 that says so`, { tag: '@smoke' }, async ({ page, expectProblem }) => {
      expectProblem(new RegExp(`^404.*${path}`));
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
      await expect(page.getByText('This page could not be found.')).toBeVisible();
    });
  }

  test('every link on the site leads somewhere', { tag: '@smoke' }, async ({ page, request, baseURL }) => {
    test.setTimeout(60_000);
    const links = new Map<string, string>();
    for (const { path } of PAGES) {
      await page.goto(path);
      await expect(page.locator('a[href]').first()).toBeAttached();
      const collect = async () => {
        for (const href of await page.locator('a[href]').evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href))) {
          if (!links.has(href)) links.set(href, path);
        }
      };
      if (path === '/blog.html') await expect(page.getByRole('heading', { level: 2 })).toHaveCount(posts.length);
      await collect();
      if (path !== '/') continue;
      await openHome(page);
      for (let i = 0; i < 7; i++) {
        await collect();
        await next(page).tap();
      }
    }
    const broken: string[] = [];
    for (const [href, from] of links) {
      const url = new URL(href);
      if (url.protocol === 'mailto:') {
        if (!/^[^@\s]+@[^@\s]+\.\w+$/.test(url.pathname)) broken.push(`${href} (on ${from})`);
        continue;
      }
      // Other people's sites are their own business, and most turn robots away.
      if (url.origin !== new URL(baseURL!).origin) continue;
      const response = await request.get(url.pathname + url.search);
      if (!response.ok()) broken.push(`${response.status()} ${href} (on ${from})`);
      const id = url.hash.slice(1);
      // These open something over the homepage, and menu.spec opens each of them.
      if (id && !['brew', 'hats', 'story'].includes(id) && !(await response.text()).includes(`id="${id}"`)) broken.push(`nothing at ${href} (on ${from})`);
    }
    expect(links.size).toBeGreaterThan(25);
    expect(broken).toEqual([]);
  });

  test('the sitemap, share pictures and icons all exist', { tag: '@smoke' }, async ({ page, request }) => {
    const sitemap = await (await request.get('/sitemap.xml')).text();
    const places = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
    expect(places).toEqual(expect.arrayContaining(['/', '/experience', '/projects', '/consulting', '/blog.html', '/council']));
    const needed = new Set(places);
    for (const path of places) {
      await page.goto(path);
      const assets = await page
        .locator('meta[property="og:image"], meta[name="twitter:image"], link[rel~="icon"], link[rel="apple-touch-icon"]')
        .evaluateAll((all) => all.map((el) => el.getAttribute('content') ?? el.getAttribute('href')!));
      expect.soft(assets.length, `${path} has a picture to share`).toBeGreaterThan(1);
      for (const a of assets) {
        const url = new URL(a, page.url());
        needed.add(url.pathname + url.search);
      }
    }
    for (const path of needed) expect.soft((await request.get(path)).status(), path).toBe(200);
  });
});
