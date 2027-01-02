import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import sitemap from '@/app/sitemap';
import { metadata } from '@/app/consulting/page';
import { STEPS } from '@/components/pocket/steps';
import { CONSULTING_COPY, PROJECT_EMAIL } from '@/data/consulting';
import { ROLES } from '@/data/experience';
import { HAT_LIST } from '@/data/hats';
import { CONSULTING, EMAIL } from '@/data/links';
import { WORK_PLACES } from '@/data/menu';
import { SITE_URL } from '@/data/site';
import { ConsultingPage } from './ConsultingPage';

const html = renderToStaticMarkup(createElement(ConsultingPage));
const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replaceAll('&amp;', '&'));

describe('the page', () => {
  it('has three things, one example, one email button and the ways out', () => {
    expect(html.match(/<li/g)).toHaveLength(3);
    for (const help of CONSULTING_COPY.helps) expect(html).toContain(help);
    expect(hrefs).toEqual(['/', ...WORK_PLACES.map((p) => p.href), CONSULTING_COPY.example.link.href, PROJECT_EMAIL]);
  });

  it('shows the address, and takes nothing from the visitor', () => {
    expect(html.replace('<wbr/>', '')).toContain(`>${EMAIL}<`);
    expect(html).not.toMatch(/<(form|input|textarea|iframe)/);
  });

  it('points its example at a role that exists', () => {
    const [path, id] = CONSULTING_COPY.example.link.href.split('#');
    expect(path).toBe('/experience');
    expect(ROLES.map((r) => r.id)).toContain(id);
  });

  it('uses no long dashes', () => {
    expect(html + JSON.stringify(metadata) + decodeURIComponent(PROJECT_EMAIL)).not.toMatch(/[\u2013\u2014]/);
  });
});

it('starts an email with a subject and a message', () => {
  const url = new URL(PROJECT_EMAIL);
  expect(url.protocol + url.pathname).toBe(`mailto:${EMAIL}`);
  expect(url.searchParams.get('subject')).toBe('AI project');
  expect(url.searchParams.get('body')).toMatch(/^Hi Rohan,\r\n/);
  // Some mail apps show a literal + for a space.
  expect(PROJECT_EMAIL).not.toContain('+');
});

describe('the ways in', () => {
  it('leads here from the pill, the last phone step and the Consulting hat', () => {
    expect(CONSULTING.href).toBe('/consulting');
    expect(STEPS.at(-1)?.aside).toBe(CONSULTING);
    expect(HAT_LIST.find((h) => h.id === 'consulting')?.proof.href).toBe('/consulting');
  });

  it('is in the sitemap, with its own canonical link and a share picture', () => {
    expect(sitemap().map((e) => e.url)).toContain(`${SITE_URL}/consulting`);
    expect(metadata.alternates?.canonical).toBe('/consulting');
    expect(metadata.openGraph).toMatchObject({ url: '/consulting', images: ['/assets/og-card.jpg'] });
  });
});
