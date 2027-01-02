'use client';

import React, { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { RohanPortrait } from '@/components/hats/portrait/RohanPortrait';
import { HAT_LIST } from '@/data/hats';

/** Rohan tries on every hat once, then keeps the first. */
export function HatParade() {
  const [worn, setWorn] = useState(0);
  const still = useReducedMotion();

  useEffect(() => {
    if (still || worn >= HAT_LIST.length) return;
    const t = setTimeout(() => setWorn(worn + 1), 1300);
    return () => clearTimeout(t);
  }, [worn, still]);

  return <RohanPortrait size={200} hat={HAT_LIST[worn % HAT_LIST.length].id} />;
}
