import React from 'react';
import Link from 'next/link';
import { WORK_PLACES } from '@/data/menu';
import styles from './WorkLinks.module.css';

/**
 * Experience and Projects, next to the mark. The work pages pass the one they
 * are on. Everywhere else this is the desktop's half of the phone menu: it shows
 * exactly where the menu doesn't.
 */
export function WorkLinks({ current, className = '' }: { current?: string; className?: string }) {
  return (
    <nav aria-label="Work" className={`${styles.links} ${current ? '' : styles.desktopOnly} ${className}`}>
      {WORK_PLACES.map(({ menu, href }) => (
        <Link key={href} href={href} className={styles.link} aria-current={href === current ? 'page' : undefined}>
          {menu}
        </Link>
      ))}
    </nav>
  );
}
