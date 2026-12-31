'use client';

import React from 'react';
import { STICKERS, type BoardHandlers } from '@/data/stickers';
import { AirPodsArt, useAirPods } from '@/components/stickers/specialized/AirPodsSticker';
import { CameraArt } from '@/components/stickers/specialized/CameraSticker';
import { CoffeeMachineArt, useCoffeeMachine } from '@/components/stickers/specialized/CoffeeMachineSticker';
import { EmailArt } from '@/components/stickers/specialized/EmailSticker';
import { FolderArt } from '@/components/stickers/specialized/FolderSticker';
import { HatRackArt } from '@/components/stickers/specialized/HatRackSticker';
import { WheelArt } from '@/components/stickers/specialized/WheelSticker';
import { CouncilEntryArt } from '@/components/council/portraits';
import { FixedCTA } from '@/components/ui/FixedCTA';
import { PocketSticker } from './PocketSticker';
import styles from './Pocket.module.css';

/*
 * The phone homepage: a sticker-bombed poster, then the card deck, then a loose
 * pile. PocketPoster and PocketPile are the two halves around the deck; the work
 * doors and the deck are the same elements the desktop board uses. All of it is
 * placed in CSS, so the server's first paint is already the right layout.
 */

/** Rohan, life size for a phone, with the stickers that say who he is. */
export function PocketPoster({ handlers }: { handlers: BoardHandlers }) {
  return (
    <section className={styles.poster} aria-label="Rohan">
      <PocketSticker id="portrait" onTap={handlers.portraitClick}>
        {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized webp, and the first thing painted */}
        <img src={STICKERS.portrait.image} alt="" width={525} height={920} fetchPriority="high" draggable={false} />
      </PocketSticker>
      {/* The two word stickers deal the card that backs them up. */}
      <PocketSticker id="founder" label="Ex-founder: how I got here" onTap={() => handlers.showCard('how-i-got-here')}>
        <Tag>ex-founder</Tag>
      </PocketSticker>
      <PocketSticker id="pm" label="AI product manager: what I do" onTap={() => handlers.showCard('what-i-do')}>
        <Tag hot>ai product manager</Tag>
      </PocketSticker>
      <PocketSticker id="linkedin" href={STICKERS.linkedin.href}>
        <Icon src={STICKERS.linkedin.image} />
      </PocketSticker>
      <PocketSticker id="email" href={STICKERS.email.href}>
        <EmailArt />
      </PocketSticker>
      <PocketSticker id="charminar" onTap={handlers.charminarFact}>
        <Icon src={STICKERS.charminar.image} />
      </PocketSticker>
      <PocketSticker id="terrapin" onTap={handlers.terrapinFact}>
        <Icon src={STICKERS.terrapin.image} />
      </PocketSticker>
    </section>
  );
}

/** Big ones open something. Small ones have a story. */
export function PocketPile({ handlers, writingCount }: { handlers: BoardHandlers; writingCount?: number }) {
  const machine = useCoffeeMachine(handlers.brewCoffee);
  const pods = useAirPods(handlers.toggleMusic);

  return (
    <>
      <section className={styles.pile} aria-label="More stickers">
        <PocketSticker id="council" href={STICKERS.council.href}>
          <CouncilEntryArt size={116} />
          <span className={styles.chip}>THE COUNCIL</span>
        </PocketSticker>
        <PocketSticker id="hats" onTap={handlers.openHats}>
          <HatRackArt />
        </PocketSticker>
        <PocketSticker id="coffeeMachine" onTap={machine.tap}>
          <CoffeeMachineArt brewing={machine.brewing} />
        </PocketSticker>
        <PocketSticker id="wheel" href={STICKERS.wheel.href}>
          <WheelArt />
        </PocketSticker>
        <PocketSticker
          id="writing"
          href={STICKERS.writing.href}
          label={writingCount ? `Writing: ${writingCount} posts` : undefined}
        >
          <FolderArt count={writingCount} />
        </PocketSticker>
        <PocketSticker id="plane" onTap={handlers.travelList}>
          <Icon src={STICKERS.plane.image} />
        </PocketSticker>
        <PocketSticker id="camera" onTap={handlers.cameraVibes}>
          <CameraArt />
        </PocketSticker>
        <PocketSticker id="airpods" onTap={pods.tap}>
          <AirPodsArt open={pods.open} />
        </PocketSticker>
        <PocketSticker id="beach" onTap={handlers.beachVibes}>
          <Icon src={STICKERS.beach.image} />
        </PocketSticker>
        <PocketSticker id="gym" onTap={handlers.gymVibes}>
          <Icon src={STICKERS.gym.image} />
        </PocketSticker>
        <PocketSticker id="coffee" onTap={handlers.coffeeVibes}>
          <Icon src={STICKERS.coffee.image} />
        </PocketSticker>
        <PocketSticker id="pickleball" onTap={handlers.pickleballVibes}>
          <Icon src="/assets/icons/racket.webp" />
        </PocketSticker>
      </section>
      <footer className={styles.foot}>
        <FixedCTA inFlow />
      </footer>
    </>
  );
}

function Icon({ src }: { src: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- pre-sized webp, like every image on the board
    <img className={styles.icon} src={src} alt="" width={96} height={96} loading="lazy" draggable={false} />
  );
}

function Tag({ hot, children }: { hot?: boolean; children: React.ReactNode }) {
  return <span className={`${styles.tag} ${hot ? styles.hot : ''}`}>{children}</span>;
}
