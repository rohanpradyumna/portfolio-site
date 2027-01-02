import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HAT_LIST } from './hats';
import { ROLES } from './experience';
import { PROJECTS } from './projects';
import { STOIC_QUOTES } from './quotes';
import { BOOK, judge, withRun } from '@/components/espresso/run';
import { formatDate, getPost } from '@/lib/posts';
import index from '../../public/posts/index.json';

const PUBLIC = join(process.cwd(), 'public');

describe('posts', () => {
  it('every post in the folder is listed, and every listed post can be read', async () => {
    const files = readdirSync(join(PUBLIC, 'posts')).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3));
    const published = await Promise.all(files.map(async (slug) => ((await getPost(slug)) ? [slug] : [])));
    expect(index.map((p) => p.slug).sort()).toEqual(published.flat().sort());
  });

  // The list reads index.json and the page reads the post's own header. They are typed by hand, twice.
  it.each(index)('$slug says the same in the list and on its page', async ({ slug, title, date, tags }) => {
    const post = await getPost(slug);
    expect(post?.meta).toMatchObject({ title, date, tags });
    expect(post!.body.trim().length).toBeGreaterThan(200);
  });

  it('has nothing to say about a post that does not exist', async () => {
    expect(await getPost('no-such-post')).toBeNull();
  });

  it('shows the written date, whatever the time zone', () => {
    expect(formatDate('2026-06-16')).toBe('June 16, 2026');
    expect(formatDate('soon')).toBe('soon');
  });
});

describe('links between pages', () => {
  it('every hat’s receipt points at a job that is there', () => {
    const jobs = ROLES.flatMap((r) => [r.id, ...(r.inside ? [r.inside.id] : [])]);
    for (const { proof } of HAT_LIST) {
      const [path, id] = proof.href.split('#');
      if (path === '/experience') expect(jobs).toContain(id);
    }
  });

  it('every project has its picture', () => {
    for (const { print } of PROJECTS) expect(existsSync(join(PUBLIC, print.image)), print.image).toBe(true);
  });
});

it('every ending of the espresso film has its quote', () => {
  const endings = [
    BOOK,
    withRun(BOOK, { stirred: false }),
    withRun(BOOK, { grind: 'coarse' }),
    withRun(BOOK, { grind: 'fine' }),
    withRun(BOOK, { paddle: [[0, 9]] }),
    withRun(BOOK, { stopSec: 18 }),
    withRun(BOOK, { stopSec: 40 }),
  ].map(judge);
  expect(new Set(endings.map((v) => v.id)).size).toBe(7);
  const quotes = STOIC_QUOTES.map((q) => q.text);
  for (const v of endings) expect(quotes, v.id).toContain(v.quote);
});
