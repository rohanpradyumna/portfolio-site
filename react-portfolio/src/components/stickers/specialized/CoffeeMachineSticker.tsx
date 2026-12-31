'use client';

import React, { useState } from 'react';
import { Sticker, StickerProps } from '../base/Sticker';
import { useAudio } from '@/hooks/useAudio';
import { preloadEspresso } from '@/components/espresso';
import styles from './CoffeeMachineSticker.module.css';

export interface CoffeeMachineStickerProps extends Omit<StickerProps, 'children' | 'onClick'> {
  /** The machine keeps brewing until this settles. */
  onBrew?: () => void | Promise<void>;
}

/** One tap: the machine shakes and steams until the film is ready to play. */
export function useCoffeeMachine(onBrew?: () => void | Promise<void>) {
  const [brewing, setBrewing] = useState(false);
  const { playBrewSound } = useAudio();

  const tap = () => {
    if (brewing) return;
    setBrewing(true);
    playBrewSound();
    // The brew animation is the loading screen.
    preloadEspresso().catch(() => {});

    setTimeout(async () => {
      await onBrew?.();
      setBrewing(false);
    }, 1400);
  };

  return { brewing, tap };
}

export function CoffeeMachineArt({ brewing }: { brewing: boolean }) {
  return (
    <div style={{ position: 'relative', width: 100, height: 130 }}>
      {/* Steam particles - only visible when brewing */}
      <div
        className={styles.steamContainer}
        style={{
          opacity: brewing ? 1 : 0,
        }}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className={brewing ? styles.steam : ''}
            style={{
              left: 10 + i * 10,
              animationDelay: `${i * 0.12}s`,
              animationDuration: `${0.8 + i * 0.15}s`,
            }}
          />
        ))}
      </div>

      {/* Coffee machine body */}
      <div
        className={brewing ? styles.machineShake : ''}
        style={{
          width: 100,
          height: 110,
          boxSizing: 'border-box',
        }}
      >
        <img
          src="/assets/icons/coffee-machine.webp"
          alt="Coffee Machine"
          draggable="false"
          loading="lazy"
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            pointerEvents: 'none',
          }}
        />

        {/* Coffee drip animation overlay */}
        {brewing && <div className={styles.coffeeDrip} />}
      </div>

      {/* BREW ME label */}
      <div
        className={!brewing ? styles.brewPulse : ''}
        style={{
          position: 'absolute',
          bottom: 0,
          left: '50%',
          transform: 'translateX(-50%)',
          background: brewing ? '#8B4513' : '#6b3a1f',
          color: '#faf7ef',
          fontFamily: 'var(--font-mono)',
          fontSize: 11,
          fontWeight: 700,
          lineHeight: 1.2,
          padding: '4px 10px',
          borderRadius: 6,
          letterSpacing: '0.03em',
          whiteSpace: 'nowrap',
          border: '2px solid #fff',
          transition: 'background 0.3s',
        }}
      >
        {brewing ? 'BREWING...' : 'BREW ME'}
      </div>
    </div>
  );
}

export function CoffeeMachineSticker({ onBrew, ...props }: CoffeeMachineStickerProps) {
  const { brewing, tap } = useCoffeeMachine(onBrew);

  return (
    <Sticker {...props} onClick={tap}>
      <CoffeeMachineArt brewing={brewing} />
    </Sticker>
  );
}
