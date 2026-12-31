// What each sticker says and where it goes, shared by the desktop board and the
// phone homepage. Layout belongs to each of them; an edit here changes both.

interface StickerInfo {
  /** Spoken name on phones, where there is no hover chip to explain a sticker. */
  label: string;
  /** Hover chip on the desktop board. */
  peek?: string;
  image?: string;
  /** Set when the sticker leaves the board for a page, a profile or a mail app. */
  href?: string;
}

const icon = (name: string) => `/assets/icons/${name}.webp`;

export const STICKERS = {
  portrait: { label: 'That’s me', peek: "that's me", image: '/assets/rohan-casual-cut.webp' },
  charminar: { label: 'Hyderabad', peek: 'hyderabad', image: icon('charminar') },
  terrapin: { label: 'Go Terps', peek: 'go terps', image: icon('terrapin') },
  linkedin: {
    label: 'LinkedIn',
    peek: 'linkedin ↗',
    image: icon('linkedin'),
    href: 'https://www.linkedin.com/in/rohanpradyumna/',
  },
  email: { label: 'Email me', peek: 'say hi', href: 'mailto:pradyumnarohan@gmail.com' },
  council: { label: 'The Council', peek: 'the council has opinions →', href: '/council' },
  hats: { label: 'What you get: pick a hat', peek: 'try on a hat →' },
  wheel: { label: 'Rabbit holes', peek: 'find something to learn →', href: '/wheel' },
  writing: { label: 'Writing', href: '/blog.html' },
  coffeeMachine: { label: 'Brew me: the espresso film' },
  plane: { label: 'Where I’ve been', peek: "where i've been", image: icon('plane') },
  camera: { label: 'Street photos', peek: 'street photos' },
  airpods: { label: 'Press play', peek: 'press play' },
  pickleball: { label: 'Racket sports', peek: 'racket sports' },
  beach: { label: 'Beach brain', peek: 'beach brain', image: icon('beach') },
  gym: { label: 'The grind', peek: 'the grind', image: icon('gym') },
  coffee: { label: 'Coffee talk', peek: 'coffee talk', image: icon('coffee') },
} satisfies Record<string, StickerInfo>;

export type StickerId = keyof typeof STICKERS;

/** Everything a tap can do. The page owns these; both boards call them. */
export interface BoardHandlers {
  openLinkedIn: () => void;
  openEmail: () => void;
  charminarFact: () => void;
  travelList: () => void;
  beachVibes: () => void;
  pickleballVibes: () => void;
  cameraVibes: () => void;
  coffeeVibes: () => void;
  gymVibes: () => void;
  portraitClick: () => void;
  toggleMusic: () => void;
  terrapinFact: () => void;
  openHats: () => void;
  openWriting: () => void;
  openWheel: () => void;
  openCouncil: () => void;
  /** Deal the deck to a card and bring it into view. */
  showCard: (id: string) => void;
  brewCoffee: () => void | Promise<void>;
}
