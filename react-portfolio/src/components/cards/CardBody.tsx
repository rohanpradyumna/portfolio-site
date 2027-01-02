'use client';

import React from 'react';
import { Card } from '@/types';

interface CardBodyProps {
  card: Card;
}

const titleStyle = {
  fontFamily: 'var(--font-serif)',
  fontSize: 30,
  fontStyle: 'italic' as const,
  color: '#f5f2e8',
  letterSpacing: '-0.01em',
};

const footStyle = {
  marginTop: 14,
  fontFamily: 'var(--font-mono)',
  fontSize: 12,
  color: 'rgba(245,242,232,0.62)',
};

const ctaBtn = {
  display: 'inline-block',
  padding: '8px 14px',
  background: 'var(--accent-orange)',
  color: '#faf7ef',
  fontFamily: 'var(--font-mono)',
  fontSize: 12,
  fontWeight: 600,
  borderRadius: 8,
  textDecoration: 'none',
  letterSpacing: '0.02em',
};

export function CardBody({ card }: CardBodyProps) {
  if (card.kind === 'intro') {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: 19,
            lineHeight: 1.5,
            fontWeight: 500,
            textWrap: 'pretty' as const,
          }}
        >
          {card.body}
        </div>
        <div style={footStyle}>{card.foot}</div>
      </div>
    );
  }

  if (card.kind === 'quote') {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <div
          style={{
            fontFamily: 'var(--font-serif)',
            fontSize: 28,
            lineHeight: 1.25,
            fontStyle: 'italic',
            color: '#f5f2e8',
            textWrap: 'balance' as const,
          }}
        >
          {card.body}
        </div>
        <div style={footStyle}>{card.foot}</div>
      </div>
    );
  }

  if (card.kind === 'cta') {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <div style={titleStyle}>{card.title}</div>
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: 14,
            lineHeight: 1.55,
            color: 'rgba(245,242,232,0.85)',
            marginTop: 10,
            textWrap: 'pretty' as const,
          }}
        >
          {card.body}
        </div>
        <div style={{ marginTop: 14 }}>
          <a href="mailto:pradyumnarohan@gmail.com" style={ctaBtn}>
            {card.foot} →
          </a>
        </div>
      </div>
    );
  }

  // bullets
  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
      <div style={titleStyle}>{card.title}</div>
      <ul style={{ listStyle: 'none', padding: 0, margin: '10px 0 0' }}>
        {card.items.map((t, i) => (
          <li
            key={i}
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 13.5,
              lineHeight: 1.55,
              color: 'rgba(245,242,232,0.92)',
              padding: '5px 0',
              display: 'flex',
              gap: 10,
            }}
          >
            <span style={{ color: 'var(--accent-orange)', flexShrink: 0 }}>▸</span>
            <span style={{ textWrap: 'pretty' as const }}>{t}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
