// Things Rohan has built, in the order they sit on the cutting mat at /projects.
// Only link public repositories: check with `gh repo view <name>` first. A
// project with nothing public to link to simply has no `links`.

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
  /** What is printed on the piece: a real screenshot, or the command that installs it. */
  print: { image: string; alt: string } | { command: string };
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
    id: 'ai-governance',
    name: 'AI governance skills',
    kind: 'Agent skills',
    description:
      'Two skills that let a coding agent draft a company’s AI governance program: policy, agent standards, risk register and a NIST AI RMF evaluation.',
    stack: ['Agent Skills', 'NIST AI RMF', 'ISO 42001', 'EU AI Act'],
    code: { label: 'View on GitHub', href: `${GITHUB_URL}/ai-governance-skills` },
    print: { command: 'npx skills add rohanpradyumna/ai-governance-skills' },
  },
  {
    id: 'naupa',
    name: 'NAUPA II report checker',
    kind: 'Claude Code skill',
    description:
      'Format rules, state rules and a checker script for NAUPA II files, the fixed-width format US states use for unclaimed property reports.',
    stack: ['Claude Code', 'Python'],
    code: { label: 'View on GitHub', href: `${GITHUB_URL}/naupa2-report-standards-skill` },
    print: { command: 'npx skills add rohanpradyumna/naupa2-report-standards-skill' },
  },
  {
    id: 'ojas-mithra',
    name: 'Ojas Mithra',
    kind: 'Product site',
    description:
      'The site for a small house of bio-enzyme cleaning essentials and Ayurvedic preparations, made by hand in rural south India.',
    stack: ['Next.js', 'GSAP', 'Lenis'],
    live: { label: 'Visit the site', href: 'https://ojas-mitra.vercel.app' },
    code: { label: 'Code', href: `${GITHUB_URL}/ojas-mitra` },
    print: { image: '/assets/projects/ojas-mithra.webp', alt: 'The Ojas Mithra homepage' },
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
