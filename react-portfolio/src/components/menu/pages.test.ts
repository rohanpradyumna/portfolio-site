import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { ConsultingPage } from '@/components/consulting/ConsultingPage';
import { CouncilExperience } from '@/components/council/CouncilExperience';
import { WheelExperience } from '@/components/wheel/WheelExperience';
import { ExperiencePage } from '@/components/work/ExperiencePage';
import { ProjectsPage } from '@/components/work/ProjectsPage';
import CouncilPrivacyPage from '@/app/council/privacy/page';
import { WORK_PLACES } from '@/data/menu';
import Home from '@/app/page';
import BlogPostPage from '@/app/blog/[slug]/page';

const pages: Record<string, () => ReactElement | Promise<ReactElement>> = {
  '/': () => createElement(Home),
  '/experience': () => createElement(ExperiencePage),
  '/projects': () => createElement(ProjectsPage),
  '/consulting': () => createElement(ConsultingPage),
  '/council': () => createElement(CouncilExperience),
  '/council/privacy': () => createElement(CouncilPrivacyPage),
  '/wheel': () => createElement(WheelExperience),
  '/blog/why-i-build': () => BlogPostPage({ params: Promise.resolve({ slug: 'why-i-build' }) }),
};

// blog.html has its own check, in staticMenu.test.ts.
it.each(Object.keys(pages))('%s has the menu, once', async (path) => {
  const html = renderToStaticMarkup(await pages[path]());
  expect(html.match(/data-menu/g)).toHaveLength(1);
});

// The homepage has its own doors to the two.
it.each(Object.keys(pages).filter((path) => path !== '/'))('%s links straight to Experience and Projects', async (path) => {
  const html = renderToStaticMarkup(await pages[path]());
  const nav = html.match(/<nav aria-label="Work".*?<\/nav>/g);
  expect(nav).toHaveLength(1);
  expect([...nav![0].matchAll(/href="([^"]+)"/g)].map((m) => m[1])).toEqual(WORK_PLACES.map((p) => p.href));
});
