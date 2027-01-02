'use client';

import React from 'react';
import Link from 'next/link';
import { Takeover } from '@/components/experience/Takeover';
import { CARDS } from '@/data/cards';
import { LINKS } from '@/data/links';
import { Action } from './Action';
import { STEPS, type Opens } from './steps';
import styles from './PocketSheets.module.css';

interface SheetProps {
  open: boolean;
  keepMounted: boolean;
  onClose: () => void;
}

/** Everything on the site, as plain words. */
export function PocketMenu({ brewing, onOpen, ...sheet }: SheetProps & { brewing: boolean; onOpen: (what: Opens) => void }) {
  return (
    <Takeover {...sheet} labelledBy="pocket-menu" className={styles.sheet}>
      <Head id="pocket-menu" title="Menu" onClose={sheet.onClose} />
      <ul className={styles.menu}>
        <li>
          <Link href="/experience">Experience</Link>
        </li>
        <li>
          <Link href="/projects">Projects</Link>
        </li>
        {STEPS.flatMap((s) => s.actions).map((action) => (
          <li key={action.menu}>
            <Action action={action} onOpen={onOpen}>
              {brewing && action.opens === 'espresso' ? 'Warming up…' : action.menu}
            </Action>
          </li>
        ))}
      </ul>
    </Takeover>
  );
}

/** The desktop's card deck, told straight through. */
export function PocketStory(sheet: SheetProps) {
  return (
    <Takeover {...sheet} labelledBy="pocket-story" className={styles.sheet}>
      <Head id="pocket-story" title="My story" onClose={sheet.onClose} />
      {CARDS.map((card, i) => {
        if (card.kind === 'bullets') {
          return (
            <section key={i}>
              <h3>{card.title}</h3>
              <ul>
                {card.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          );
        }
        if (card.kind === 'cta') {
          return (
            <section key={i}>
              <h3>{card.title}</h3>
              <p>{card.body}</p>
              <p className={styles.links}>
                <a href={LINKS.email}>Email me</a>
                <a href={LINKS.linkedin} target="_blank" rel="noreferrer">
                  LinkedIn
                </a>
              </p>
            </section>
          );
        }
        return (
          <section key={i}>
            <p className={styles.lead}>{card.body}</p>
            <p>{card.foot}</p>
          </section>
        );
      })}
    </Takeover>
  );
}

function Head({ id, title, onClose }: { id: string; title: string; onClose: () => void }) {
  return (
    <header className={styles.head}>
      <h2 id={id}>{title}</h2>
      <button type="button" onClick={onClose} data-autofocus>
        Close
      </button>
    </header>
  );
}
