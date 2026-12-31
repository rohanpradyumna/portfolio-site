import React from 'react';
import Link from 'next/link';
import styles from './WorkFooter.module.css';

interface WorkFooterProps {
  /** The other work page, as the next thing to read. */
  next: { href: string; label: string; line: string };
  onMat?: boolean;
}

export function WorkFooter({ next, onMat }: WorkFooterProps) {
  return (
    <footer className={`${styles.footer} ${onMat ? styles.onMat : ''}`}>
      <Link href={next.href} className={styles.next}>
        <span className={styles.line}>{next.line}</span>
        <span className={styles.label}>
          {next.label} <span aria-hidden="true">→</span>
        </span>
      </Link>
      <ul className={styles.links}>
        <li>
          <a href="mailto:pradyumnarohan@gmail.com">Email me</a>
        </li>
        <li>
          <a href="https://www.linkedin.com/in/rohanpradyumna/" target="_blank" rel="noreferrer">
            LinkedIn
          </a>
        </li>
        <li>
          <a href="https://github.com/rohanpradyumna" target="_blank" rel="noreferrer">
            GitHub
          </a>
        </li>
      </ul>
    </footer>
  );
}
