import React from 'react';
import Link from 'next/link';
import { BadgeArt, MatArt } from './DoorArt';
import styles from './WorkDoors.module.css';

/**
 * The two ways into the work. They look like stickers but they are real links:
 * they never drag, they can be opened in a new tab, and they come before every
 * sticker for the keyboard. Each one is an object from the page it opens (a
 * staff badge, an offcut of the cutting mat), so the name is all it has to say.
 */
export function WorkDoors() {
  return (
    <nav aria-label="Work" className={styles.doors}>
      <Link href="/experience" className={`${styles.door} ${styles.experience}`}>
        <BadgeArt className={styles.art} />
        <span className={styles.name}>Experience</span>
      </Link>
      <Link href="/projects" className={`${styles.door} ${styles.projects}`}>
        <MatArt className={styles.art} />
        <span className={styles.name}>Projects</span>
      </Link>
    </nav>
  );
}
