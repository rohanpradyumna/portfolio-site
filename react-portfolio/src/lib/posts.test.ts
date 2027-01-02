import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import BlogPostPage from '@/app/blog/[slug]/page';
import { LINKS } from '@/data/links';
import { getPostList, nextPost } from './posts';

const post = (slug: string, date: string) => ({ slug, date, title: slug });

describe('nextPost', () => {
  // Out of order on purpose: the dates decide, not the file.
  const posts = [post('old', '2024-01-01'), post('new', '2026-01-01'), post('middle', '2025-01-01')];

  it('goes back in time, then round to the newest', () => {
    expect(['new', 'middle', 'old'].map((s) => nextPost(posts, s)?.slug)).toEqual(['middle', 'old', 'new']);
  });

  it('has nothing to offer when there is only one post', () => {
    expect(nextPost([posts[0]], 'old')).toBeNull();
    expect(nextPost([], 'old')).toBeNull();
  });

  it('offers the newest from a post that is not in the list', () => {
    expect(nextPost(posts, 'unlisted')?.slug).toBe('new');
  });
});

describe('the end of a post', () => {
  it('is the next post and an email link, for every post', async () => {
    const posts = await getPostList();
    for (const { slug } of posts) {
      const page = await BlogPostPage({ params: Promise.resolve({ slug }) });
      const end = renderToStaticMarkup(createElement('div', null, page)).match(/<footer class="postEnd">.*?<\/footer>/)![0];
      const hrefs = [...end.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
      expect(hrefs).toEqual([`/blog/${nextPost(posts, slug)!.slug}`, LINKS.email]);
    }
  });
});
