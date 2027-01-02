import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { LINKS } from '@/data/links';
import { MENU } from '@/data/menu';
import { withMenu } from './staticMenu';

const WRITING = join(process.cwd(), 'public', LINKS.writing);

// Fails when the two differ. `npx vitest run staticMenu -u` writes the page again.
it('the Writing page has the same menu as the rest of the site', async () => {
  await expect(withMenu(readFileSync(WRITING, 'utf8'), MENU, LINKS.writing)).toMatchFileSnapshot(WRITING);
});

it('refuses a page with nowhere to put the menu', () => {
  expect(() => withMenu('<body></body>', MENU, '/blog.html')).toThrow();
});
