import type { Metadata } from 'next';
import { ConsultingPage } from '@/components/consulting/ConsultingPage';

const title = 'AI consulting · Rohan Pradyumna';
const description =
  'Three things Rohan Pradyumna can help with: finding out if your AI is any good, getting a demo into production, and pressure-testing an idea first.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/consulting' },
  openGraph: { title, description, url: '/consulting', type: 'website', images: ['/assets/og-card.jpg'] },
  twitter: { card: 'summary_large_image', title, description, images: ['/assets/og-card.jpg'] },
};

export default function Page() {
  return <ConsultingPage />;
}
