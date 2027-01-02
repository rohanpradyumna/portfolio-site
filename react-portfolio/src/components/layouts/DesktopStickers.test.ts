import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { DesktopStickers } from './DesktopStickers';

it('gives every sticker a name a screen reader can say', () => {
  const html = renderToStaticMarkup(
    createElement(DesktopStickers, { positions: {}, portraitW: 210, portraitH: 315, handlers: {} as never })
  );
  const names = [...html.matchAll(/role="button"[^>]*aria-label="([^"]*)"/g)].map((m) => m[1]);
  expect(names.length).toBeGreaterThan(15);
  expect(new Set(names).size).toBe(names.length);
  // The fallback in Sticker.tsx is "Sticker" and the id.
  for (const name of names) expect(name).not.toMatch(/^Sticker /);
});
