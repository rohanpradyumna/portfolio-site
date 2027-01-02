import React from 'react';
import { CouncilEntryArt } from '@/components/council/portraits';
import { EmailArt } from '@/components/stickers/specialized/EmailSticker';
import { FolderArt } from '@/components/stickers/specialized/FolderSticker';
import { WheelArt } from '@/components/stickers/specialized/WheelSticker';
import { CONSULTING } from '@/data/links';
import { PLACES, type MenuItem } from '@/data/menu';
import { HatParade } from './HatParade';

export interface StepAction extends MenuItem {
  /** On the button. The menu has its own word for the same place. */
  label: string;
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
    actions: [{ label: 'My story', ...PLACES.story }],
  },
  {
    id: 'hats',
    name: 'A few hats',
    line: 'Pick one. See what you get.',
    art: <HatParade />,
    actions: [{ label: 'Try one on', ...PLACES.hats }],
  },
  {
    id: 'espresso',
    name: 'Good espresso',
    line: 'Bean to cup. You pull the shot.',
    // eslint-disable-next-line @next/next/no-img-element -- 21KB icon shared with the board
    art: <img src="/assets/icons/coffee-machine.png" alt="" width={512} height={512} draggable={false} />,
    actions: [{ label: 'Brew one', ...PLACES.espresso }],
  },
  {
    id: 'council',
    name: 'The Council',
    line: 'Bring a question. They rarely agree.',
    art: <CouncilEntryArt size={120} />,
    actions: [{ label: 'Ask them', ...PLACES.council }],
  },
  {
    id: 'wheel',
    name: 'Rabbit holes',
    line: 'A random topic, and a way to learn it.',
    art: <WheelArt />,
    actions: [{ label: 'Find one', ...PLACES.wheel }],
  },
  {
    id: 'writing',
    name: 'Writing',
    line: 'On building, startups and visa math.',
    art: <FolderArt />,
    actions: [{ label: 'Read', ...PLACES.writing }],
  },
  {
    id: 'hello',
    name: 'Say hi',
    line: 'I actually reply.',
    art: <EmailArt />,
    actions: [
      { label: 'Email me', ...PLACES.email },
      { label: 'LinkedIn', ...PLACES.linkedin },
    ],
    aside: CONSULTING,
  },
];
