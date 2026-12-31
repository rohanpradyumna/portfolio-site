'use client';

import React, { useRef, useState } from 'react';
import { Sticker, StickerProps } from '../base/Sticker';
import { useAudio } from '@/hooks/useAudio';
import styles from './AirPodsSticker.module.css';

export interface AirPodsStickerProps extends Omit<StickerProps, 'children' | 'onClick'> {
  onPlay?: () => void;
}

/** One tap: the case opens with a chirp, then the player comes up. */
export function useAirPods(onPlay?: () => void) {
  const [open, setOpen] = useState(false);
  const busy = useRef(false);
  const { playOpenSound } = useAudio();

  const tap = () => {
    if (busy.current) return;
    busy.current = true;
    setOpen(true);
    playOpenSound();

    setTimeout(() => {
      onPlay?.();
      setTimeout(() => {
        setOpen(false);
        busy.current = false;
      }, 800);
    }, 400);
  };

  return { open, tap };
}

export function AirPodsArt({ open }: { open: boolean }) {
  return (
    <div
      style={{
        width: 90,
        height: 100,
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
        overflow: 'visible',
      }}
    >
      <img
        src="/assets/icons/earphone.webp"
        alt="AirPods"
        draggable="false"
        loading="lazy"
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          pointerEvents: 'none',
          transform: open ? 'scale(1.1)' : 'scale(1)',
          transition: 'transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)',
        }}
      />
      {/* Music notes animation when open */}
      {open && (
        <>
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className={styles.musicNote}
              style={{
                top: -10 - i * 8,
                left: 20 + i * 20,
                animationDelay: `${i * 0.15}s`,
              }}
            >
              ♪
            </div>
          ))}
        </>
      )}
    </div>
  );
}

export function AirPodsSticker({ onPlay, ...props }: AirPodsStickerProps) {
  const { open, tap } = useAirPods(onPlay);

  return (
    <Sticker {...props} onClick={tap}>
      <AirPodsArt open={open} />
    </Sticker>
  );
}
