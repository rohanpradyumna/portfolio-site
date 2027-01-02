import type { Page } from '@playwright/test';

export interface AuditOptions {
  /** Look only inside this, for something open over the page. */
  within?: string;
  tapTargets?: boolean;
}

/**
 * What a person would call broken about the layout on screen, as sentences:
 * sideways scrolling, text off the edge, cut off or printed over other text,
 * and controls that are covered or too small for a thumb.
 */
export function auditLayout(page: Page, { within = 'body', tapTargets = true }: AuditOptions = {}) {
  return page.evaluate(
    ({ within, tapTargets }) => {
      const EDGE = 1.5;
      const TAP = 44;
      const problems: string[] = [];
      const root = document.querySelector(within)!;
      const W = document.documentElement.clientWidth;
      const H = window.innerHeight;
      const name = (el: Element) => {
        const text = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
        return `${el.tagName.toLowerCase()} "${text}"`;
      };
      const style = (el: Element) => getComputedStyle(el);
      const up = (el: Element | null, test: (el: Element) => boolean) => {
        for (let e = el; e; e = e.parentElement) if (test(e)) return e;
        return null;
      };
      // Read out but never seen: clipped to a pixel.
      const spokenOnly = (el: Element) => Boolean(up(el, (e) => {
        const s = style(e);
        return s.position === 'absolute' && s.overflow === 'hidden' && (e as HTMLElement).offsetWidth <= 1;
      }));
      const shown = (el: Element) => {
        if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
        return !spokenOnly(el);
      };
      const scrollsSideways = (el: Element) => /auto|scroll/.test(style(el).overflowX) && el.scrollWidth > el.clientWidth + EDGE;

      /* Sideways scrolling, of the page or of anything that scrolls up and down in it. */
      const scrollers = [document.documentElement, document.body, ...root.querySelectorAll('*')].filter(
        (el) => el === document.documentElement || /auto|scroll/.test(style(el).overflowY)
      );
      for (const el of scrollers) {
        if (!shown(el)) continue;
        // A wide table or a long line of code slides in a box of its own. The page around it shouldn't.
        if (el !== document.documentElement && el.scrollHeight <= el.clientHeight + EDGE) continue;
        const hides = /hidden|clip/.test(style(el).overflowX);
        if (!hides && el.scrollWidth > el.clientWidth + EDGE && el.clientWidth > W * 0.6) {
          problems.push(`scrolls sideways by ${el.scrollWidth - el.clientWidth}px: ${name(el)}`);
        }
      }

      /* Every line of text on the page, and where it landed. */
      const lines: { el: Element; r: DOMRect; text: string }[] = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      while (walker.nextNode()) {
        const node = walker.currentNode;
        const el = node.parentElement!;
        const text = node.textContent!.trim();
        if (!text || /^(script|style|noscript|title)$/i.test(el.tagName) || el.closest('svg')) continue;
        if (!shown(el) || el.closest('[aria-hidden="true"]')) continue;
        range.selectNodeContents(node);
        for (const r of range.getClientRects()) if (r.width > 1) lines.push({ el, r, text: text.slice(0, 40) });
      }

      for (const { el, r, text } of lines) {
        if ((r.left < -EDGE || r.right > W + EDGE) && !up(el, scrollsSideways)) {
          problems.push(`off the edge (${Math.round(r.left)} to ${Math.round(r.right)} of ${W}): "${text}"`);
        }
        const box = up(el, (e) => /hidden|clip/.test(`${style(e).overflowX} ${style(e).overflowY}`) && e !== document.body && e !== document.documentElement);
        if (box && !up(el, scrollsSideways)) {
          const b = box.getBoundingClientRect();
          const x = /hidden|clip/.test(style(box).overflowX) ? Math.max(b.left - r.left, r.right - b.right) : 0;
          const y = /hidden|clip/.test(style(box).overflowY) ? Math.max(b.top - r.top, r.bottom - b.bottom) : 0;
          // A line box is taller than its letters, so a few pixels of it can go missing unseen.
          if (x > EDGE || y > r.height * 0.25) problems.push(`cut off: "${text}"`);
        }
      }

      // Letters fill roughly the middle 60% of their line box.
      const core = (r: DOMRect) => ({ l: r.left + 1, r: r.right - 1, t: r.top + r.height * 0.2, b: r.bottom - r.height * 0.2 });
      const fixed = (el: Element) => up(el, (e) => /fixed|sticky/.test(style(e).position));
      for (let i = 0; i < lines.length; i++) {
        for (let j = i + 1; j < lines.length; j++) {
          const [a, b] = [core(lines[i].r), core(lines[j].r)];
          if (a.l >= b.r || b.l >= a.r || a.t >= b.b || b.t >= a.b) continue;
          // Something pinned passes over the page as it scrolls, by design.
          if (fixed(lines[i].el) !== fixed(lines[j].el)) continue;
          problems.push(`printed over each other: "${lines[i].text}" and "${lines[j].text}"`);
        }
      }

      /* Controls: can they be hit, and by a thumb? */
      const controls = [...root.querySelectorAll('a[href], button, summary, textarea, [role="slider"]')].filter((el) => {
        const r = el.getBoundingClientRect();
        return shown(el) && !el.closest('[aria-hidden="true"]') && r.width > 0 && style(el).pointerEvents !== 'none';
      });
      const scrolled = scrollers.map((el) => [el, el.scrollTop] as const);
      for (const el of controls) {
        el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        const rects = [...el.getClientRects()];
        const r = rects.sort((a, b) => b.width * b.height - a.width * a.height)[0];
        const x = Math.min(W - 1, Math.max(0, r.left + r.width / 2));
        const y = Math.min(H - 1, Math.max(0, r.top + r.height / 2));
        const mine = (px: number, py: number) => {
          const hit = document.elementFromPoint(px, py);
          return Boolean(hit && (el.contains(hit) || (hit as HTMLLabelElement).control === el));
        };
        if (!mine(x, y)) {
          const hit = document.elementFromPoint(x, y);
          problems.push(`covered: ${name(el)} is under ${hit ? name(hit) : 'nothing'}`);
          continue;
        }
        if (!tapTargets) continue;
        // A link inside a sentence is as tall as its line: nothing to be done, and WCAG agrees.
        const inSentence = el.tagName === 'A' && style(el).display === 'inline' && Boolean(el.closest('p, li, td, h1, h2, h3, blockquote'));
        if (inSentence) continue;
        const reach = (dx: number, dy: number) => {
          let d = 0;
          while (d < TAP && mine(x + dx * (d + 1), y + dy * (d + 1))) d++;
          return d;
        };
        const w = reach(-1, 0) + reach(1, 0) + 1;
        const h = reach(0, -1) + reach(0, 1) + 1;
        if (w < TAP - 0.5 || h < TAP - 0.5) problems.push(`too small to tap (${w}x${h}): ${name(el)}`);
      }
      for (const [el, top] of scrolled) el.scrollTop = top;
      return [...new Set(problems)];
    },
    { within, tapTargets }
  );
}
