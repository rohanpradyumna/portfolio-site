import React from 'react';
import Link from 'next/link';
import { SiteMenu } from '@/components/menu';
import { HomeMark } from '@/components/ui/HomeMark';
import styles from './WorkHeader.module.css';

const PAGES = [
  { id: 'experience', label: 'Experience', href: '/experience' },
  { id: 'projects', label: 'Projects', href: '/projects' },
] as const;

/** The bar both work pages share: home, the other page, and how to reach Rohan. */
export function WorkHeader({ current }: { current: (typeof PAGES)[number]['id'] }) {
  return (
    <header className={`${styles.bar} ${current === 'projects' ? styles.onMat : ''}`}>
      <HomeMark href="/" className={styles.mark} />
      <nav aria-label="Work" className={styles.tabs}>
        {PAGES.map((p) => (
          <Link key={p.id} href={p.href} className={styles.tab} aria-current={p.id === current ? 'page' : undefined}>
            {p.label}
          </Link>
        ))}
      </nav>
      <a href="mailto:pradyumnarohan@gmail.com" className={styles.email}>
        Email me
      </a>
      <SiteMenu className={styles.menu} />
    </header>
  );
}
