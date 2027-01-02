import type { MenuItem } from '@/data/menu';

// blog.html can't import the list, so these write the links into it as plain HTML,
// between a pair of comments.

function link({ menu, href }: MenuItem, page: string): string {
  const extra = href === page ? ' aria-current="page"' : href.startsWith('http') ? ' target="_blank" rel="noreferrer"' : '';
  return `<a href="${href}"${extra}>${menu}</a>`;
}

function fill(html: string, name: string, lines: string[], indent: string): string {
  const start = `<!-- ${name}: written from src/data/menu.ts, see the note there -->`;
  const from = html.indexOf(start);
  const to = html.indexOf(`<!-- /${name} -->`);
  if (from < 0 || to < from) throw new Error(`No "${name}" comments in the page`);
  return [html.slice(0, from) + start, ...lines.map((line) => indent + line), indent + html.slice(to)].join('\n');
}

/** `html` with the phone menu's rows written from `items`. */
export function withMenu(html: string, items: MenuItem[], page: string): string {
  return fill(html, 'menu', items.map((item) => `<li>${link(item, page)}</li>`), '      ');
}

/** `html` with the desktop's links written from `items`. */
export function withWorkLinks(html: string, items: MenuItem[], page: string): string {
  return fill(html, 'work links', items.map((item) => link(item, page)), '    ');
}
