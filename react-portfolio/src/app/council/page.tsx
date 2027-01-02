import type { Metadata, Viewport } from 'next';
import { CouncilExperience } from '@/components/council/CouncilExperience';
import { COUNCIL_COPY } from '@/data/council/copy';

const title = 'The Council · Rohan Pradyumna';
const description = `${COUNCIL_COPY.promise} Six philosophical lenses, as stickers, argue about your question. AI interpretations, open to challenge.`;

const image = {
  url: '/assets/og-council.jpg',
  width: 1200,
  height: 630,
  alt: 'The Council: six philosophers, drawn as stickers',
};

export const metadata: Metadata = {
  title,
  description,
  alternates: {
    canonical: '/council',
  },
  openGraph: {
    title,
    description,
    url: '/council',
    type: 'website',
    images: [image],
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description,
    images: [image],
  },
};

// Same as the root viewport, plus interactiveWidget: on Android the keyboard
// then shrinks the page instead of covering the composer.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#faf7ef',
  interactiveWidget: 'resizes-content',
};

export default function CouncilPage() {
  return <CouncilExperience />;
}
