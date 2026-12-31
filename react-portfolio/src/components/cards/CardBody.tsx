import React from 'react';
import { Card } from '@/types';
import styles from './CardBody.module.css';

export function CardBody({ card }: { card: Card }) {
  return (
    <div className={styles.body}>
      {card.kind === 'intro' && (
        <>
          <div className={styles.intro}>{card.body}</div>
          <div className={styles.foot}>{card.foot}</div>
        </>
      )}
      {card.kind === 'quote' && (
        <>
          <div className={styles.quote}>{card.body}</div>
          <div className={styles.foot}>{card.foot}</div>
        </>
      )}
      {card.kind === 'cta' && (
        <>
          <div className={styles.title}>{card.title}</div>
          <div className={styles.pitch}>{card.body}</div>
          <div className={styles.action}>
            <a href="mailto:pradyumnarohan@gmail.com" className={styles.button}>
              {card.foot} →
            </a>
          </div>
        </>
      )}
      {card.kind === 'bullets' && (
        <>
          <div className={styles.title}>{card.title}</div>
          <ul className={styles.list}>
            {card.items.map((t, i) => (
              <li key={i}>
                <span className={styles.tick}>▸</span>
                <span className={styles.item}>{t}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
