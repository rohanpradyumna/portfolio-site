'use client';

import React from 'react';
import { Takeover } from '@/components/experience/Takeover';
import { CARDS } from '@/data/cards';
import { LINKS } from '@/data/links';
import { SheetHead } from './SheetHead';
import styles from './PocketSheets.module.css';

interface SheetProps {
  open: boolean;
  keepMounted: boolean;
  onClose: () => void;
}

/** The desktop's card deck, told straight through. */
export function PocketStory(sheet: SheetProps) {
  return (
    <Takeover {...sheet} labelledBy="pocket-story" className={styles.sheet}>
      <SheetHead id="pocket-story" title="My story" onClose={sheet.onClose} />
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
