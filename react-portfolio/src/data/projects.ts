// Things Rohan has built, in the order they sit on the cutting mat at /projects.
// Only link public repositories: check with `gh repo view <name>` first. A
// project with nothing public to link to has neither `live` nor `code`.

export const GITHUB_URL = 'https://github.com/rohanpradyumna';
const SITE_REPO = `${GITHUB_URL}/portfolio-site`;
const SITE_SRC = `${SITE_REPO}/tree/main/react-portfolio/src`;

export interface ProjectLink {
  label: string;
  href: string;
}

export interface Project {
  id: string;
  name: string;
  /** What sort of thing it is, in a word or two. */
  kind: string;
  description: string;
  stack: string[];
  /** The live thing. Absent when there is nothing to open. */
  live?: ProjectLink;
  /** Its public source. */
  code?: ProjectLink;
  /** What is printed on the piece: a real 16:10 screenshot from public/assets/projects/. */
  print: { image: string; alt: string };
  /** Gets a full-width spot on the mat. */
  featured?: boolean;
}

export const PROJECTS: Project[] = [
  {
    id: 'espresso',
    name: 'Bean to cup',
    kind: '3D film you play',
    description:
      'A 106 second espresso film, from bean to cup. You tamp, open the paddle and stop the shot, and the coffee comes out the way you made it.',
    stack: ['three.js', 'WebGL', 'Web Audio'],
    live: { label: 'Brew one', href: '/#brew' },
    code: { label: 'Code', href: `${SITE_SRC}/components/espresso` },
    print: { image: '/assets/projects/espresso.webp', alt: 'A red 3D espresso machine pulling a shot on a wooden counter' },
    featured: true,
  },
  {
    // Local only for now: no public repo or download, so no links.
    id: 'drift',
    name: 'Drift',
    kind: 'iPhone app, not public yet',
    description:
      'A DJ for the drive. Add your own songs and pick a vibe, and it finds the beat in each one and blends it into the next.',
    stack: ['Swift', 'SwiftUI', 'AVFoundation'],
    print: {
      image: '/assets/projects/drift.webp',
      alt: 'Three Drift screens: picking a vibe, two songs mid-blend, and the next song waiting its turn',
    },
    featured: true,
  },
  {
    id: 'council',
    name: 'The Council',
    kind: 'AI web app',
    description: 'Bring a question. Six philosophical lenses, drawn as stickers, argue about it.',
    stack: ['Next.js', 'LLMs', 'Evals'],
    live: { label: 'Ask the council', href: '/council' },
    code: { label: 'Code', href: `${SITE_SRC}/components/council` },
    print: { image: '/assets/projects/council.webp', alt: 'Six illustrated philosophers sitting around a question card' },
    featured: true,
  },
  {
    id: 'rabbit-holes',
    name: 'Rabbit holes',
    kind: 'Web toy',
    description: 'Pull the lever for a random topic and a way to learn it, then take the prompt to your AI.',
    stack: ['React', 'framer-motion'],
    live: { label: 'Pull the lever', href: '/wheel' },
    code: { label: 'Code', href: `${SITE_SRC}/components/wheel` },
    print: { image: '/assets/projects/rabbit-holes.webp', alt: 'A three-reel topic machine with a yellow lever' },
  },
  {
    id: 'sticker-board',
    name: 'This sticker board',
    kind: 'Portfolio',
    description: 'The site you are on. Drag the stickers, swipe the cards, tap things to hear them.',
    stack: ['Next.js', 'React', 'framer-motion'],
    live: { label: 'Back to the board', href: '/' },
    code: { label: 'Code', href: SITE_REPO },
    print: { image: '/assets/projects/sticker-board.webp', alt: 'The sticker board homepage' },
  },
];
