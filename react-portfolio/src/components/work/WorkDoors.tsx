import React from 'react';
import Link from 'next/link';
import { ROLES } from '@/data/experience';
import styles from './WorkDoors.module.css';

const COMPANIES = ROLES.map((r) => r.short).join(', ');

/**
 * The two ways into the work, and the biggest things to click on the homepage.
 * Real links, not stickers: they never drag, they can be opened in a new tab,
 * and they come before every sticker for the keyboard. Each one is a scrap of
 * the page it opens (a badge on its strap, a corner of the cutting mat).
 */
export function WorkDoors({ className = '' }: { className?: string }) {
  return (
    <nav aria-label="Work" className={`${styles.doors} ${className}`}>
      <Link href="/experience" className={`${styles.door} ${styles.experience}`}>
        <span className={styles.name}>
          Experience <span aria-hidden="true">→</span>
        </span>
        <span className={styles.hint}>{COMPANIES}</span>
      </Link>
      <Link href="/projects" className={`${styles.door} ${styles.projects}`}>
        <span className={styles.name}>
          Projects <span aria-hidden="true">→</span>
        </span>
        <span className={styles.hint}>The Council, 3D&nbsp;espresso, agent&nbsp;skills</span>
      </Link>
    </nav>
  );
}
