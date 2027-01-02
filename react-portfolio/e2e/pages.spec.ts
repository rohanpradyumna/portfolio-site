import { CONSULTING_COPY } from '@/data/consulting';
import { ROLES } from '@/data/experience';
import { EMAIL } from '@/data/links';
import { PROJECTS } from '@/data/projects';
import { PAGES, brokenImages, expect, test } from './support';
import posts from '../public/posts/index.json';

test.describe('every page', () => {
  for (const { path, heading } of PAGES) {
    // The fixtures fail this on any console error, uncaught exception or failed request.
    test(`${path} loads whole`, { tag: '@smoke' }, async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('council:intro-seen', '1'));
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole('heading', { name: heading, exact: true }).first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await brokenImages(page)).toEqual([]);
    });
  }

  for (const { path } of PAGES.slice(1)) {
    test(`${path} has a way home`, async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('council:intro-seen', '1'));
      await page.goto(path);
      await page.getByRole('link', { name: 'rohan, back home' }).tap();
      await expect(page.getByRole('heading', { name: 'Yo, I’m Rohan' })).toBeVisible();
      expect(new URL(page.url()).pathname).toBe('/');
    });
  }
});

test.describe('Experience', () => {
  test('each badge jumps to its company’s story', async ({ page }) => {
    await page.goto('/experience');
    const badges = page.getByRole('list', { name: 'Companies' }).getByRole('link');
    await expect(badges).toHaveCount(ROLES.length);
    for (const [i, role] of ROLES.entries()) {
      await badges.nth(i).tap();
      await expect(page).toHaveURL(new RegExp(`#${role.id}$`));
      const title = page.getByRole('heading', { level: 2, name: role.company });
      await expect(title).toBeInViewport();
      // And not hiding under the bar at the top.
      await expect(async () => {
        const bar = (await page.getByRole('banner').first().boundingBox())!;
        const pinned = await page.getByRole('banner').first().evaluate((el) => /fixed|sticky/.test(getComputedStyle(el).position));
        if (pinned) expect((await title.boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height);
      }).toPass({ timeout: 3000 });
    }
  });

  test('a link to one job opens on that job', async ({ page }) => {
    await page.goto('/experience#nsp');
    await expect(page.locator('#nsp').getByRole('heading', { level: 2 })).toBeInViewport();
  });

  test('the tabs and the footer lead to Projects and back', async ({ page }) => {
    await page.goto('/experience');
    await page.getByRole('navigation', { name: 'Work' }).getByRole('link', { name: 'Projects' }).tap();
    await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
    await page.getByRole('contentinfo').getByRole('link', { name: /Experience/ }).tap();
    await expect(page.getByRole('heading', { level: 1, name: 'Experience' })).toBeVisible();
  });
});

test.describe('Projects', () => {
  test('every project is there, with its links', async ({ page }) => {
    await page.goto('/projects');
    for (const project of PROJECTS) {
      const piece = page.getByRole('article', { name: project.name });
      await expect(piece.getByRole('img', { name: project.print.alt })).toBeAttached();
      for (const link of [project.live, project.code]) {
        if (link) await expect(piece.getByRole('link', { name: new RegExp(`^${link.label} ?: ${project.name}`) })).toHaveAttribute('href', link.href);
      }
    }
  });

  test('a picture opens its project', async ({ page }) => {
    await page.goto('/projects');
    await page.getByRole('img', { name: /three-reel topic machine/ }).tap();
    await expect(page.getByRole('heading', { level: 1, name: 'Rabbit holes' })).toBeVisible();
  });
});

test.describe('AI consulting', () => {
  test('says what he helps with, and starts an email about it', async ({ page }) => {
    await page.goto('/consulting');
    await expect(page.getByRole('main').getByRole('listitem')).toHaveText(CONSULTING_COPY.helps);
    await expect(page.getByText(CONSULTING_COPY.reply)).toBeVisible();
    const email = new URL((await page.getByRole('link', { name: CONSULTING_COPY.button }).getAttribute('href'))!);
    expect(email.protocol + email.pathname).toBe(`mailto:${EMAIL}`);
    expect(email.searchParams.get('subject')).toBeTruthy();
    expect(email.searchParams.get('body')).toContain('Hi Rohan');
  });

  test('the example opens on the job it is about', async ({ page }) => {
    const { label, href } = CONSULTING_COPY.example.link;
    await page.goto('/consulting');
    await page.getByRole('link', { name: label }).tap();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.locator(`#${href.split('#')[1]}`).getByRole('heading', { level: 2 })).toBeInViewport();
  });

  test('the address can be copied, and says so', async ({ page }) => {
    await page.addInitScript(() => {
      navigator.clipboard.writeText = async (text) => void Object.assign(window, { copied: text });
    });
    await page.goto('/consulting');
    await expect(page.getByText(EMAIL)).toBeVisible();
    await page.getByRole('button', { name: 'Copy email address' }).tap();
    await expect(page.getByText('Email address copied')).toBeAttached();
    expect(await page.evaluate(() => (window as unknown as { copied: string }).copied)).toBe(EMAIL);
  });

  test('where copying is blocked, the address is selected instead', async ({ page }) => {
    await page.addInitScript(() => {
      navigator.clipboard.writeText = () => Promise.reject(new Error('blocked'));
      document.execCommand = () => false;
    });
    await page.goto('/consulting');
    await page.getByRole('button', { name: 'Copy email address' }).tap();
    await expect(page.getByText('Email address selected')).toBeAttached();
    expect(await page.evaluate(() => getSelection()!.toString().trim())).toBe(EMAIL);
  });
});

test.describe('Rabbit holes', () => {
  test('Pull prints a ticket, ready to take to an AI', async ({ page }) => {
    await page.goto('/wheel');
    await expect(page.getByText('Your ticket prints here.')).toBeVisible();
    await page.getByRole('button', { name: 'Pull' }).tap();
    const ticket = page.getByRole('article');
    await expect(ticket).toBeInViewport();
    const topic = await ticket.getByRole('heading').innerText();
    for (const ai of ['Claude', 'ChatGPT']) {
      const href = await ticket.getByRole('link', { name: `Open in ${ai}` }).getAttribute('href');
      expect(new URL(href!).searchParams.get('q')).toContain(topic);
    }
    await ticket.getByText('Read the prompt').tap();
    await expect(ticket.getByRole('paragraph').filter({ hasText: topic })).toBeVisible();
  });

  test('a held reel stays put, and all held refuses to spin', async ({ page }) => {
    await page.goto('/wheel?t=does-not-exist');
    await page.getByRole('button', { name: 'Hold the topic' }).tap();
    // A topic lives inside its subject, so that is held with it.
    await expect(page.getByRole('button', { name: 'Hold the subject' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Hold the how to learn it' }).tap();
    await page.getByRole('button', { name: 'Pull' }).tap();
    await expect(page.getByText('Everything is held. Let go of a reel to spin.').last()).toBeVisible();
    await page.getByRole('button', { name: 'Hold the how to learn it' }).tap();
    await page.getByRole('button', { name: 'Pull' }).tap();
    const first = await page.getByRole('article').getByRole('heading').innerText();
    await expect(page.getByRole('button', { name: 'Pull' })).toHaveAttribute('aria-disabled', 'false');
    await page.getByRole('button', { name: 'Pull' }).tap();
    await expect(page.getByRole('button', { name: 'Pull' })).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByRole('button', { name: 'Pull' })).toHaveAttribute('aria-disabled', 'false');
    await expect(page.getByRole('article').getByRole('heading')).toHaveText(first);
  });

  test('a shared ticket opens the same one', async ({ page }) => {
    await page.addInitScript(() => {
      const copied: string[] = [];
      Object.assign(window, { copied });
      navigator.clipboard.writeText = async (text) => void copied.push(text);
    });
    await page.goto('/wheel');
    await page.getByRole('button', { name: 'Pull' }).tap();
    const ticket = page.getByRole('article');
    const words = await ticket.getByRole('heading').innerText();
    await ticket.getByRole('button', { name: 'Copy prompt' }).tap();
    await expect(ticket.getByRole('button', { name: 'Copied' })).toBeVisible();
    await ticket.getByRole('button', { name: 'Share this one' }).tap();
    await expect(ticket.getByRole('button', { name: 'Link copied' })).toBeVisible();
    const [prompt, link] = await page.evaluate(() => (window as unknown as { copied: string[] }).copied);
    expect(prompt).toContain(words);
    await page.goto(link);
    await expect(page.getByRole('article').getByRole('heading')).toHaveText(words);
    await expect(page).toHaveTitle(new RegExp(words.slice(0, 20).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  });
});

test.describe('Writing', () => {
  test('lists every post, newest first, and filters by tag', async ({ page }) => {
    await page.goto('/blog.html');
    const titles = page.getByRole('heading', { level: 2 });
    const newestFirst = [...posts].sort((a, b) => b.date.localeCompare(a.date));
    await expect(titles).toHaveText(newestFirst.map((p) => p.title));
    await page.getByRole('button', { name: 'philosophy' }).tap();
    await expect(titles).toHaveText(newestFirst.filter((p) => p.tags.includes('philosophy')).map((p) => p.title));
    await page.getByRole('button', { name: 'all posts' }).tap();
    await expect(titles).toHaveCount(posts.length);
  });

  test('a card opens its post, and "all posts" comes back', async ({ page }) => {
    await page.goto('/blog.html');
    await page.getByRole('link', { name: new RegExp(posts[0].title) }).tap();
    await expect(page.getByRole('heading', { level: 1, name: posts[0].title })).toBeVisible();
    await page.getByRole('link', { name: 'all posts' }).tap();
    await expect(page.getByRole('heading', { level: 1, name: 'writing' })).toBeVisible();
  });

  test('each post leads to the next, and the oldest back to the newest', async ({ page }) => {
    const newestFirst = [...posts].sort((a, b) => b.date.localeCompare(a.date));
    await page.goto(`/blog/${newestFirst[0].slug}`);
    for (const post of [...newestFirst.slice(1), newestFirst[0]]) {
      await page.getByRole('link', { name: /^Next post/ }).tap();
      await expect(page.getByRole('heading', { level: 1, name: post.title })).toBeVisible();
      // At its beginning, not wherever the last one was left.
      await expect(page.getByRole('heading', { level: 1, name: post.title })).toBeInViewport();
      await expect(page.locator('footer').getByRole('link', { name: 'Email me' })).toHaveAttribute('href', `mailto:${EMAIL}`);
    }
  });

  test('a post scrolls to its last line', async ({ page }) => {
    await page.goto(`/blog/${posts[0].slug}`);
    const last = page.locator('.postBody > *').last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
  });

  test('a post reads itself aloud, pauses and stops', async ({ page }) => {
    // Pretend speech: real voices differ by machine, and would be heard.
    await page.addInitScript(() => {
      const spoken: string[] = [];
      Object.assign(window, { spoken });
      const synth = window.speechSynthesis;
      synth.speak = (u) => void spoken.push(u.text);
      synth.cancel = () => {};
    });
    await page.goto(`/blog/${posts[0].slug}`);
    await page.getByRole('button', { name: /^listen · \d+ min$/ }).tap();
    const player = page.getByRole('region', { name: 'Read aloud' });
    await expect(player.getByText('reading aloud')).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { spoken: string[] }).spoken[0])).toContain(posts[0].title);
    await player.getByRole('button', { name: 'Pause' }).tap();
    await expect(player.getByText('paused')).toBeVisible();
    await player.getByRole('button', { name: 'Stop reading' }).tap();
    await expect(player).toBeHidden();
  });
});
