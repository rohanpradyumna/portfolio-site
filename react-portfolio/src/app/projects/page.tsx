import type { Metadata } from 'next';
import { ProjectsPage } from '@/components/work/ProjectsPage';

const title = 'Projects · Rohan Pradyumna';
const description =
  'Things Rohan Pradyumna has built: a 3D espresso film, The Council, a rabbit hole machine, open source agent skills and more, with live links and code.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/projects' },
  openGraph: { title, description, url: '/projects', type: 'website', images: ['/assets/og-card.jpg'] },
  twitter: { card: 'summary_large_image', title, description, images: ['/assets/og-card.jpg'] },
};

export default function Page() {
  return <ProjectsPage />;
}
