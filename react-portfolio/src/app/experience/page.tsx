import type { Metadata } from 'next';
import { ExperiencePage } from '@/components/work/ExperiencePage';

const title = 'Experience · Rohan Pradyumna';
const description =
  'Where Rohan Pradyumna has worked: Yottaflex, NSP Systems, Intripid and Flock Shopping. The problem, the call and the result behind each role.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/experience' },
  openGraph: { title, description, url: '/experience', type: 'website', images: ['/assets/og-card.jpg'] },
  twitter: { card: 'summary_large_image', title, description, images: ['/assets/og-card.jpg'] },
};

export default function Page() {
  return <ExperiencePage />;
}
