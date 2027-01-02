import type { MenuItem } from '@/data/menu';

const START = '<!-- menu: written from src/data/menu.ts, see the note there -->';
const END = '<!-- /menu -->';

/** The menu's rows as plain HTML, for a page that can't import them. */
function menuRows(items: MenuItem[], page: string): string {
  return items
    .map(({ menu, href }) => {
      const extra = href === page ? ' aria-current="page"' : href.startsWith('http') ? ' target="_blank" rel="noreferrer"' : '';
      return `      <li><a href="${href}"${extra}>${menu}</a></li>`;
    })
    .join('\n');
}

/** `html` with the rows between its two menu comments replaced. */
export function withMenu(html: string, items: MenuItem[], page: string): string {
  const from = html.indexOf(START);
  const to = html.indexOf(END);
  if (from < 0 || to < from) throw new Error(`No menu comments in ${page}`);
  return `${html.slice(0, from)}${START}\n${menuRows(items, page)}\n      ${html.slice(to)}`;
}
