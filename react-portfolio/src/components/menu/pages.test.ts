import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { ConsultingPage } from '@/components/consulting/ConsultingPage';
import { CouncilExperience } from '@/components/council/CouncilExperience';
import { WheelExperience } from '@/components/wheel/WheelExperience';
import { ExperiencePage } from '@/components/work/ExperiencePage';
import { ProjectsPage } from '@/components/work/ProjectsPage';
import CouncilPrivacyPage from '@/app/council/privacy/page';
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
