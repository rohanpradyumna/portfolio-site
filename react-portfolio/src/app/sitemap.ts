import type { MetadataRoute } from 'next';
import fs from 'node:fs';
import path from 'node:path';
import { SITE_URL } from '@/data/site';

interface PostIndexEntry {
  slug: string;
  date: string;
}

// Read the same index the blog page consumes so the sitemap can never drift
// from the actual post list. Runs at build time on the server.
function readPosts(): PostIndexEntry[] {
  try {
    const file = path.join(process.cwd(), 'public', 'posts', 'index.json');
    return JSON.parse(fs.readFileSync(file, 'utf8')) as PostIndexEntry[];
  } catch {
    return [];
  }
}

export default function sitemap(): MetadataRoute.Sitemap {
  const posts = readPosts();

  return [
    {
      url: SITE_URL,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 1,
    },
    ...['/experience', '/projects', '/consulting'].map((path) => ({
      url: `${SITE_URL}${path}`,
      lastModified: new Date(),
      changeFrequency: 'monthly' as const,
      priority: 0.9,
    })),
    {
      url: `${SITE_URL}/blog.html`,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/council`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    ...posts.map((p) => ({
      url: `${SITE_URL}/blog/${p.slug}`,
      lastModified: new Date(p.date),
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    })),
  ];
}
