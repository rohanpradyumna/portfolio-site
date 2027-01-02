import { auditLayout } from './audit';
import { expect, test } from './support';
import { settle, VIEWS } from './views';

/*
 * The reader's own text size, at 200%. Phones do it with text-size-adjust, which
 * enlarges every letter and nothing else. Only Chromium can be told to do it in a test.
 */
test.use({ contextOptions: { reducedMotion: 'reduce' } });

test.describe('readable at twice the text size', () => {
  for (const view of VIEWS) {
    test(view.name, async ({ page }) => {
      test.setTimeout(60_000);
      await page.addInitScript(() => {
        new MutationObserver((_, me) => {
          if (!document.head) return;
          const style = document.createElement('style');
          style.textContent = '* { text-size-adjust: 200% !important; -webkit-text-size-adjust: 200% !important; }';
          document.head.append(style);
          me.disconnect();
        }).observe(document, { childList: true, subtree: true });
      });
      for (const size of [{ width: 390, height: 844 }, { width: 320, height: 568 }]) {
        await page.setViewportSize(size);
        await page.evaluate(() => localStorage.clear()).catch(() => {});
        await view.open(page);
        await settle(page);
        // Targets only grow with the text, and layout.spec has measured them.
        expect.soft(await auditLayout(page, { within: view.within, tapTargets: false }), `${size.width}x${size.height}`).toEqual([]);
      }
    });
  }
});
