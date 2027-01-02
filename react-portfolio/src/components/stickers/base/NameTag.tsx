import React from 'react';
import { useResponsive } from '@/hooks/useDimensions';

/** The little black label on a sticker that leads somewhere. */
export function NameTag({ children, left = '50%', bottom = -2 }: { children: string; left?: string; bottom?: number }) {
  const { s } = useResponsive();
  return (
    <div
      style={{
        position: 'absolute',
        bottom,
        left,
        transform: 'translateX(-50%)',
        background: 'var(--card-bg)',
        color: 'var(--paper)',
        fontFamily: 'var(--font-mono)',
        fontSize: s(11),
        fontWeight: 700,
        lineHeight: 1.2,
        padding: `${s(3)}px ${s(8)}px`,
        borderRadius: s(4),
        letterSpacing: '0.03em',
        whiteSpace: 'nowrap',
        border: '2px solid var(--paper)',
      }}
    >
      {children}
    </div>
  );
}
