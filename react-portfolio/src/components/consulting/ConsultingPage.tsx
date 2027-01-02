import React from 'react';
import Link from 'next/link';
import { SiteMenu } from '@/components/menu';
import { HomeMark } from '@/components/ui/HomeMark';
import { CONSULTING_COPY as copy, PROJECT_EMAIL } from '@/data/consulting';
import { WorkLinks } from '@/components/work/WorkLinks';
import { CopyEmail } from './CopyEmail';
import styles from './ConsultingPage.module.css';

/** For people who might hire Rohan: three things, one example, one button. Keep it that short. */
export function ConsultingPage() {
  return (
    <div className={styles.page} data-scroll-page>
      <header className={styles.bar}>
        <HomeMark href="/" />
        <WorkLinks className={styles.workLinks} />
        <SiteMenu className={styles.menu} />
      </header>
      <main className={styles.main}>
        <div className={styles.intro}>
          <h1>{copy.title}</h1>
          <p>{copy.lede}</p>
        </div>
        {/* Safari drops list semantics along with the bullets unless the role is spelled out. */}
        <ul role="list" className={styles.helps}>
          {copy.helps.map((help) => (
            <li key={help}>{help}</li>
          ))}
        </ul>
        <p className={styles.example}>
          {copy.example.text} <Link href={copy.example.link.href}>{copy.example.link.label}</Link>
        </p>
        <div className={styles.contact}>
          <a href={PROJECT_EMAIL} className={styles.button}>
            {copy.button}
          </a>
          <p>{copy.reply}</p>
          <CopyEmail />
        </div>
      </main>
    </div>
  );
}
