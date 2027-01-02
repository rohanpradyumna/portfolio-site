import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const html = readFileSync(join(process.cwd(), 'public/blog.html'), 'utf8');

// Nothing renders here, so this guards the one rule that stops it.
it("the cards' entrance can't make the Writing page scroll sideways", () => {
  expect(html).toMatch(/#root \{ overflow-x: clip; \}/);
  // It has to be the full-width wrapper. On .content it would cut the cards' shadows on wide screens.
  expect(html).toMatch(/<div id="root"><\/div>/);
  expect(html.match(/#root\b[^{]*\{/g)).toHaveLength(1);
  expect(html.match(/overflow-x:/g)).toHaveLength(1);
});
