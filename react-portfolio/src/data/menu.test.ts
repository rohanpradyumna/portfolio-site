import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STEPS } from '@/components/pocket/steps';
import { MENU } from './menu';

describe('the menu', () => {
  it('reaches everything a homepage step does', () => {
    const hrefs = MENU.map((m) => m.href);
    for (const action of STEPS.flatMap((s) => s.actions)) expect(hrefs).toContain(action.href);
  });

  it('lists each place once', () => {
    expect(new Set(MENU.map((m) => m.href)).size).toBe(MENU.length);
    expect(new Set(MENU.map((m) => m.menu)).size).toBe(MENU.length);
  });

  it('only links to pages that exist', () => {
    for (const { href } of MENU.filter((m) => m.href.startsWith('/'))) {
      const path = href.split('#')[0];
      const file = path.endsWith('.html') ? join('public', path) : join('src/app', path, 'page.tsx');
      expect(existsSync(join(process.cwd(), file)), href).toBe(true);
    }
  });
});
