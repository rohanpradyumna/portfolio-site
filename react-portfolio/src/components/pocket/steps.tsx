import React from 'react';
import { CouncilEntryArt } from '@/components/council/portraits';
import { EmailArt } from '@/components/stickers/specialized/EmailSticker';
import { FolderArt } from '@/components/stickers/specialized/FolderSticker';
import { WheelArt } from '@/components/stickers/specialized/WheelSticker';
import { CONSULTING, LINKS } from '@/data/links';
import { HatParade } from './HatParade';

export type Opens = 'story' | 'hats' | 'espresso';

export interface StepAction {
  /** On the button. */
  label: string;
  /** In the menu. */
  menu: string;
  href?: string;
  opens?: Opens;
}

export interface Step {
  id: string;
  name: string;
  line: string;
  art: React.ReactNode;
  actions: StepAction[];
  /** A quiet link under the buttons. Not in the menu. */
  aside?: { label: string; href: string };
}

/* One thing per step. `id` also sizes its art, in PocketHome.module.css. */
export const STEPS: Step[] = [
  {
    id: 'rohan',
    name: 'Yo, I’m Rohan',
    line: 'An AI product manager.',
    // eslint-disable-next-line @next/next/no-img-element -- pre-sized webp, and the first thing painted
    art: <img src="/assets/rohan-casual-cut.webp" alt="" width={525} height={920} fetchPriority="high" draggable={false} />,
    actions: [{ label: 'My story', menu: 'My story', opens: 'story' }],
  },
  {
    id: 'hats',
    name: 'A few hats',
    line: 'Pick one. See what you get.',
    art: <HatParade />,
    actions: [{ label: 'Try one on', menu: 'Hats', opens: 'hats' }],
  },
  {
    id: 'espresso',
    name: 'Good espresso',
    line: 'Bean to cup. You pull the shot.',
    // eslint-disable-next-line @next/next/no-img-element -- 21KB icon shared with the board
    art: <img src="/assets/icons/coffee-machine.png" alt="" width={512} height={512} draggable={false} />,
    actions: [{ label: 'Brew one', menu: 'Espresso', opens: 'espresso' }],
  },
  {
    id: 'council',
    name: 'The Council',
    line: 'Bring a question. They rarely agree.',
    art: <CouncilEntryArt size={120} />,
    actions: [{ label: 'Ask them', menu: 'The Council', href: LINKS.council }],
  },
  {
    id: 'wheel',
    name: 'Rabbit holes',
    line: 'A random topic, and a way to learn it.',
    art: <WheelArt />,
    actions: [{ label: 'Find one', menu: 'Rabbit holes', href: LINKS.wheel }],
  },
  {
    id: 'writing',
    name: 'Writing',
    line: 'On building, startups and visa math.',
    art: <FolderArt />,
    actions: [{ label: 'Read', menu: 'Writing', href: LINKS.writing }],
  },
  {
    id: 'hello',
    name: 'Say hi',
    line: 'I actually reply.',
    art: <EmailArt />,
    actions: [
      { label: 'Email me', menu: 'Email', href: LINKS.email },
      { label: 'LinkedIn', menu: 'LinkedIn', href: LINKS.linkedin },
    ],
    aside: CONSULTING,
  },
];
