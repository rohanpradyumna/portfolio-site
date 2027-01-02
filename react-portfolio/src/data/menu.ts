import { CONSULTING, LINKS } from './links';

/** What opens over the homepage rather than living at an address of its own. */
export type Opens = 'story' | 'hats' | 'espresso';

export interface MenuItem {
  menu: string;
  /** From any other page. `opens` wins on the homepage. */
  href: string;
  opens?: Opens;
}

/**
 * Everywhere the site goes, in menu order. Every page's menu is made from this
 * list, so a new page is one line here. The homepage's steps point into it too.
 *
 * blog.html is a static file with its own copy. After a change here, run
 * `npx vitest run staticMenu -u` to write it. `npm test` fails until you do.
 */
export const PLACES = {
  experience: { menu: 'Experience', href: '/experience' },
  projects: { menu: 'Projects', href: '/projects' },
  consulting: { menu: 'Consulting', href: CONSULTING.href },
  story: { menu: 'My story', href: '/#story', opens: 'story' },
  hats: { menu: 'Hats', href: '/#hats', opens: 'hats' },
  espresso: { menu: 'Espresso', href: '/#brew', opens: 'espresso' },
  council: { menu: 'The Council', href: LINKS.council },
  wheel: { menu: 'Rabbit holes', href: LINKS.wheel },
  writing: { menu: 'Writing', href: LINKS.writing },
  email: { menu: 'Email', href: LINKS.email },
  linkedin: { menu: 'LinkedIn', href: LINKS.linkedin },
  github: { menu: 'GitHub', href: LINKS.github },
} satisfies Record<string, MenuItem>;

export const MENU: MenuItem[] = Object.values(PLACES);

/** The two every desktop page links to directly (WorkLinks, and the same pair in blog.html). */
export const WORK_PLACES: MenuItem[] = [PLACES.experience, PLACES.projects];
