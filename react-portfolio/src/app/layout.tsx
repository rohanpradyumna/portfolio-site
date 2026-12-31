import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import "@/styles/theme.css";
import "@/styles/globals.css";

// next/font hashes family names, so components must reach these through the
// --font-serif/sans/mono tokens in theme.css, never by literal family name.
const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  variable: "--font-instrument-serif",
  display: "swap",
  weight: "400",
  style: ["normal", "italic"],
});

const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist",
  display: "swap",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://rohanpradyumna.vercel.app"),
  alternates: {
    canonical: "/",
  },
  title: "Rohan Pradyumna | AI Product Manager & Consultant",
  description: "Rohan Pradyumna is an AI product manager and consultant. Former founder of Intripid, now building YottaBuilder at Yottaflex.",
  keywords: ["AI product manager", "AI consultant", "product management", "AI", "portfolio"],
  authors: [{ name: "Rohan Pradyumna" }],
  openGraph: {
    title: "Rohan Pradyumna | AI Product Manager & Consultant",
    description: "Rohan Pradyumna is an AI product manager and consultant. Former founder of Intripid, now building YottaBuilder at Yottaflex.",
    type: "website",
    locale: "en_US",
    url: "/",
    siteName: "Rohan Pradyumna",
    images: [
      {
        url: "/assets/og-card.jpg",
        width: 1200,
        height: 630,
        alt: "Rohan Pradyumna, AI Product Manager & Consultant",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Rohan Pradyumna | AI Product Manager & Consultant",
    description: "Rohan Pradyumna is an AI product manager and consultant. Former founder of Intripid, now building YottaBuilder at Yottaflex.",
    images: ["/assets/og-card.jpg"],
  },
  icons: {
    icon: "/assets/icons/favicon-256.png",
    apple: "/assets/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#faf7ef",
};

// Person structured data so search engines and AI answer engines can identify
// who this site belongs to, what he does, and where else he lives online.
const personSchema = {
  "@context": "https://schema.org",
  "@type": "Person",
  name: "Rohan Pradyumna",
  url: "https://rohanpradyumna.vercel.app",
  image: "https://rohanpradyumna.vercel.app/assets/og-card.jpg",
  jobTitle: "AI Product Manager",
  worksFor: {
    "@type": "Organization",
    name: "Yottaflex",
  },
  alumniOf: {
    "@type": "CollegeOrUniversity",
    name: "Robert H. Smith School of Business, University of Maryland",
  },
  email: "mailto:pradyumnarohan@gmail.com",
  sameAs: ["https://www.linkedin.com/in/rohanpradyumna/", "https://github.com/rohanpradyumna"],
  description:
    "AI product manager and consultant. Founded Intripid (AI travel app, 15K users, Antler-backed). Now building YottaBuilder, an AI-powered SDLC platform, at Yottaflex.",
  knowsAbout: [
    "Artificial Intelligence",
    "Product Management",
    "AI Product Management",
    "AI Consulting",
    "SDLC Automation",
    "Startups",
    "Developer Tools",
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${instrumentSerif.variable} ${geist.variable} ${geistMono.variable}`}
    >
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(personSchema) }}
        />
        {children}
        <Analytics />
      </body>
    </html>
  );
}
