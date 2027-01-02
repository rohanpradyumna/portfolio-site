import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { LINKS } from '@/data/links';
import { MENU, WORK_PLACES } from '@/data/menu';
import { withMenu, withWorkLinks } from './staticMenu';

const WRITING = join(process.cwd(), 'public', LINKS.writing);

// Fails when the two differ. `npx vitest run staticMenu -u` writes the page again.
it('the Writing page has the same menu and links as the rest of the site', async () => {
  const html = withMenu(readFileSync(WRITING, 'utf8'), MENU, LINKS.writing);
  await expect(withWorkLinks(html, WORK_PLACES, LINKS.writing)).toMatchFileSnapshot(WRITING);
});

it('refuses a page with nowhere to put them', () => {
  expect(() => withMenu('<body></body>', MENU, '/blog.html')).toThrow();
  expect(() => withWorkLinks('<body></body>', WORK_PLACES, '/blog.html')).toThrow();
});
