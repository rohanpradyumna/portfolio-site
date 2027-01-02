import React from 'react';
import { SiteMenu } from '@/components/menu';
import { HomeMark } from '@/components/ui/HomeMark';
import { PLACES } from '@/data/menu';
import { WorkLinks } from './WorkLinks';
import styles from './WorkHeader.module.css';

/** The bar both work pages share: home, the other page, and how to reach Rohan. */
export function WorkHeader({ current }: { current: 'experience' | 'projects' }) {
  return (
    <header className={`${styles.bar} ${current === 'projects' ? styles.onMat : ''}`}>
      <HomeMark href="/" className={styles.mark} />
      <WorkLinks current={PLACES[current].href} className={styles.tabs} />
      <a href="mailto:pradyumnarohan@gmail.com" className={styles.email}>
        Email me
      </a>
      <SiteMenu className={styles.menu} />
    </header>
  );
}
