import dynamic from 'next/dynamic';

const loadFilm = () => import('./EspressoFilm').then((m) => m.EspressoFilm);

/** The film and three.js stay out of the board's bundle until someone presses brew. */
export const EspressoFilm = dynamic(loadFilm, { ssr: false });

/** Fetch everything the film needs. Rejects if the network lets us down. */
export function preloadEspresso(): Promise<unknown> {
  return Promise.all([loadFilm(), import('./engine'), import('./audio')]);
}
