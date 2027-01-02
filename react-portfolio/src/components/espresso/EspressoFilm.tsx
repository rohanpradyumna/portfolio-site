'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Takeover } from '@/components/experience/Takeover';
import { MenuButton } from '@/components/menu/MenuButton';
import { HomeMark } from '@/components/ui/HomeMark';
import { getAudioContext } from '@/hooks/useAudio';
import { StoicQuote } from '@/types';
import { STOIC_QUOTES } from '@/data/quotes';
import { PHONE_QUERY } from '@/utils/breakpoints';
import type { Engine, Projected } from './engine';
import type { EspressoAudio } from './audio';
import type { Rect } from './camera';
import type { Tier } from './types';
import { CHAPTERS, DURATION, chapterIndexAt, clamp01, lerp } from './timeline';
import { BOOK, judge, shotOf, type Grind, type Run, type Verdict } from './run';
import { createPerformer, type Moment } from './perform';
import { HandsOn, type HandsOnHandle } from './HandsOn';
import { COPY, HANDS, UI } from './copy';
import type { Callout } from './copy';
import styles from './EspressoFilm.module.css';

interface EspressoFilmProps {
  open: boolean;
  onClose: () => void;
  onMenu: () => void;
  /** The menu is over it: hold the film, and leave the keys to the menu. */
  covered: boolean;
  quote: StoicQuote | null;
  /** A new line of Stoic wisdom for the next cup. */
  onReplay?: () => void;
  /** No WebGL, or the film failed to load: the caller falls back to the quote alone. */
  onFail: () => void;
}

const QUOTE_AT = 99.5;
/** After the last chapter the steam keeps drifting for a while, then the loop rests. */
const AFTERGLOW = 60;

export function EspressoFilm(props: EspressoFilmProps) {
  if (!props.open) return null;
  return <Film {...props} />;
}

function Film({ onClose, onMenu, covered, quote, onReplay, onFail }: EspressoFilmProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const cornerRef = useRef<HTMLDivElement>(null);
  const scrubRef = useRef<HTMLDivElement>(null);
  const fillRefs = useRef<(HTMLDivElement | null)[]>([]);
  const calloutRefs = useRef<(HTMLDivElement | null)[]>([]);
  const lineRefs = useRef<(SVGGElement | null)[]>([]);
  const figRefs = useRef<Record<string, HTMLElement | null>>({});
  const curveDot = useRef<SVGCircleElement>(null);
  const curveLine = useRef<SVGPolylineElement>(null);
  const curveBook = useRef<SVGPolylineElement>(null);
  const curveEnd = useRef<SVGTextElement>(null);

  const engine = useRef<Engine | null>(null);
  const audio = useRef<EspressoAudio | null>(null);
  const playhead = useRef(0);
  /** What the visitor has done so far, and whose turn it is. */
  const [performer] = useState(createPerformer);
  const handsRef = useRef<HandsOnHandle>(null);
  const momentRef = useRef<Moment | null>(null);
  const playingRef = useRef(false);
  const mutedRef = useRef(false);
  const dirty = useRef(true);
  const drag = useRef<{ id: number; x: number; y: number; az: number; el: number } | null>(null);
  const orbitGoal = useRef({ az: 0, el: 0 });
  const coveredRef = useRef(covered);
  useEffect(() => {
    coveredRef.current = covered;
  }, [covered]);
  const failRef = useRef(onFail);
  useEffect(() => {
    failRef.current = onFail;
  }, [onFail]);

  const [reduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [progress, setProgress] = useState(0);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [chapter, setChapter] = useState(0);
  const [ending, setEnding] = useState(false);
  const [dip, setDip] = useState(false);
  const [moment, setMoment] = useState<Moment | null>(null);
  const [short, setShort] = useState(false);
  const [choice, setChoice] = useState<{ grind: Grind; stirred: boolean }>({ grind: 'right', stirred: true });
  /** Set once their own shot is done. Null when they only watched. */
  const [verdict, setVerdict] = useState<Verdict | null>(null);

  const setPlay = useCallback((on: boolean) => {
    playingRef.current = on;
    setPlaying(on);
  }, []);

  /* ---- Layout: how much of the screen the captions leave for the film ---- */
  const layout = useCallback(() => {
    const e = engine.current;
    const hud = hudRef.current;
    const card = cardRef.current;
    const controls = controlsRef.current;
    if (!hud || !card || !controls) return;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const phone = window.matchMedia(PHONE_QUERY).matches;
    hud.style.setProperty('--u', String(phone ? 1 : Math.min(1.7, Math.max(0.86, Math.min(W / 1440, H / 900)))));
    if (!e) return;
    const c = card.getBoundingClientRect();
    const b = controls.getBoundingClientRect();
    let free: Rect;
    if (phone && W < H) free = { x: 0, y: 60, w: W, h: Math.max(160, c.top - 68) };
    else if (phone) free = { x: c.right, y: 8, w: W - c.right, h: b.top - 12 };
    else free = { x: c.right, y: 40, w: W - c.right, h: b.top - 56 };
    for (const [k, v] of [['--fx', free.x], ['--fy', free.y], ['--fw', free.w], ['--fh', free.h]] as const) hud.style.setProperty(k, `${v}px`);
    // The gauge and the prompt take their own strip, and the subject moves over for them.
    if (momentRef.current) {
      const strip = phone ? 84 : 92 * parseFloat(hud.style.getPropertyValue('--u'));
      free = { ...free, w: free.w - strip, h: free.h - (phone ? 52 : 40) };
    }
    size.current = { W, H };
    freeGoal.current = free;
    if (!settled.current) {
      freeRect.current = free;
      settled.current = true;
    }
    e.resize(W, H, Math.min(window.devicePixelRatio, sharpness.current), freeRect.current);
    clearTop.current = (cornerRef.current?.getBoundingClientRect().bottom ?? 56) + 8;
    dirty.current = true;
  }, []);
  /** Pixel ratio cap. Drops a step at a time on machines that can't keep up. */
  const sharpness = useRef(2);
  const freeRect = useRef<Rect>({ x: 0, y: 0, w: 1, h: 1 });
  const freeGoal = useRef<Rect>({ x: 0, y: 0, w: 1, h: 1 });
  const size = useRef({ W: 1, H: 1 });
  /** The first layout, and any on a still, lands at once. Later ones glide. */
  const settled = useRef(false);
  /** Where each label settled: its side is picked once, and it drifts after its point instead of chasing it. */
  const labels = useRef<({ key: string; right: boolean; x: number; y: number } | null)[]>([null, null]);
  const labelClock = useRef(0);
  /** Labels stay below the corner buttons. */
  const clearTop = useRef(64);

  /* ---- Per-frame HUD, written straight to the DOM ---- */
  const paintHud = useCallback((t: number) => {
    const e = engine.current;
    if (!e) return;
    const f = e.frame;
    CHAPTERS.forEach((c, i) => {
      const end = CHAPTERS[i + 1]?.start ?? DURATION;
      const el = fillRefs.current[i];
      if (el) el.style.transform = `scaleX(${clamp01((t - c.start) / (end - c.start))})`;
    });
    scrubRef.current?.setAttribute('aria-valuenow', String(Math.round(Math.min(t, DURATION))));

    const fig = figRefs.current;
    if (fig.bar) fig.bar.textContent = f.bar.toFixed(1);
    if (fig.sec) fig.sec.textContent = f.shotSec.toFixed(1);
    if (fig.gram) fig.gram.textContent = f.yieldG.toFixed(1);
    if (curveDot.current) {
      const run = performer.run;
      // A slow shot runs off the end of the chart, so the chart makes room.
      const span = Math.max(SHOT_END, f.shotSec, run.live === null ? Math.min(90, run.stopSec) : 0);
      const [x, y] = curvePoint(f.shotSec, f.bar, span);
      curveDot.current.setAttribute('cx', x.toFixed(1));
      curveDot.current.setAttribute('cy', y.toFixed(1));
      curveLine.current?.setAttribute('points', trace(run, f.shotSec, span));
      curveBook.current?.setAttribute('points', trace(BOOK, SHOT_END - 0.05, span));
      if (curveEnd.current) curveEnd.current.textContent = `${Math.round(span)} s`;
    }
    handsRef.current?.paint(f);

    // Callouts: at most two, one on a narrow screen.
    const free = freeRect.current;
    const list = COPY[f.chapter]?.callouts ?? [];
    const max = free.w < 520 ? 1 : 2;
    const live = list.filter((c) => t >= c.from && t <= c.to && (!c.when || c.when(f)) && !(momentRef.current === 'stop' && c.anchor === 'shotDisplay')).sort((a, b) => b.priority - a.priority).slice(0, max);
    const dt = t - labelClock.current;
    labelClock.current = t;
    const ease = playingRef.current && dt > 0 && dt < 0.2 ? 1 - Math.exp(-dt * 1.6) : 1;
    for (let i = 0; i < 2; i++) placeCallout(i, live[i], t);

    function placeCallout(slot: number, c: Callout | undefined, now: number) {
      const el = calloutRefs.current[slot];
      const g = lineRefs.current[slot];
      if (!el || !g || !e) return;
      const p = c && e.project(c.anchor, projected.current);
      const inside = p && p.visible && p.x > free.x - 20 && p.x < free.x + free.w && p.y > 0 && p.y < free.y + free.h + 30;
      if (!c || !p || !inside) {
        el.style.opacity = '0';
        g.style.opacity = '0';
        labels.current[slot] = null;
        return;
      }
      const text = typeof c.text === 'function' ? c.text(f) : c.text;
      if (el.textContent !== text) el.textContent = text;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const mid = free.x + free.w / 2;
      // The label sits outward of its point, and the two slots split up and down.
      const key = `${c.anchor}${c.from}`;
      const was = labels.current[slot]?.key === key ? labels.current[slot] : null;
      const right = was?.right ?? (live.length > 1 && Math.abs(p.x - mid) < 40 ? slot === 0 : p.x >= mid);
      const reach = Math.min(90, free.w * 0.12);
      const lift = slot === 0 ? -56 : 44;
      const goalX = Math.min(free.x + free.w - w - 14, Math.max(free.x + 14, right ? p.x + reach : p.x - reach - w));
      const goalY = Math.min(free.y + free.h - h - 4, Math.max(clearTop.current, p.y + lift - h / 2));
      const x = was ? was.x + (goalX - was.x) * ease : goalX;
      const y = was ? was.y + (goalY - was.y) * ease : goalY;
      labels.current[slot] = { key, right, x, y };
      const k = reducedRef.current ? 1 : Math.min(clamp01((now - c.from) / 0.35), clamp01((c.to - now) / 0.25));
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      el.style.opacity = String(k);
      g.style.opacity = String(k);
      const dot = g.lastElementChild!;
      for (let j = 0; j < 2; j++) {
        const line = g.children[j];
        line.setAttribute('x1', String(p.x));
        line.setAttribute('y1', String(p.y));
        line.setAttribute('x2', String(Math.min(x + w, Math.max(x, p.x))));
        line.setAttribute('y2', String(Math.min(y + h, Math.max(y, p.y))));
      }
      dot.setAttribute('cx', String(p.x));
      dot.setAttribute('cy', String(p.y));
    }
  }, [performer]);
  const projected = useRef<Projected>({ x: 0, y: 0, visible: false });
  const reducedRef = useRef(reduced);
  const judged = useRef(false);

  /* ---- Boot ---- */
  useEffect(() => {
    let dead = false;
    let raf = 0;
    let last = 0;
    let slow = 1 / 60;
    let lastDrop = 0;
    let made: Engine | null = null;
    const abort = new AbortController();
    let snd: EspressoAudio | null = null;

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const e = engine.current;
      if (!e) return;
      const dt = Math.min(0.1, (now - (last || now)) / 1000);
      last = now;
      if (coveredRef.current) {
        snd?.sync(e.frame, false);
        return;
      }
      if (playingRef.current) {
        slow = slow * 0.96 + dt * 0.04;
        if (slow > 1 / 38 && sharpness.current > 1 && now - lastDrop > 2500) {
          sharpness.current = Math.max(1, Math.min(window.devicePixelRatio, sharpness.current) - 0.35);
          lastDrop = now;
          slow = 1 / 60;
          layout();
        }
        const before = playhead.current;
        const t = performer.advance(before, dt);
        playhead.current = t;
        // The tamp bottoms out under their finger.
        if (before < 43.4 && t >= 43.4 && momentRef.current === 'tamp') navigator.vibrate?.(22);
        if (playhead.current > DURATION + AFTERGLOW) setPlay(false);
      }
      // Let go and the camera eases back to its shot.
      const goal = orbitGoal.current;
      const o = e.orbit;
      const k = 1 - Math.exp(-dt * (drag.current ? 14 : 3.2));
      if (Math.abs(goal.az - o.az) + Math.abs(goal.el - o.el) > 0.01) {
        o.az += (goal.az - o.az) * k;
        o.el += (goal.el - o.el) * k;
        dirty.current = true;
      }
      const from = freeRect.current;
      const to = freeGoal.current;
      if (Math.abs(from.w - to.w) + Math.abs(from.h - to.h) + Math.abs(from.x - to.x) + Math.abs(from.y - to.y) > 0.5) {
        const g = playingRef.current ? 1 - Math.exp(-dt * 7) : 1;
        freeRect.current = { x: lerp(from.x, to.x, g), y: lerp(from.y, to.y, g), w: lerp(from.w, to.w, g), h: lerp(from.h, to.h, g) };
        e.resize(size.current.W, size.current.H, Math.min(window.devicePixelRatio, sharpness.current), freeRect.current);
        dirty.current = true;
      }
      if (!playingRef.current && !dirty.current) {
        snd?.sync(e.frame, false);
        return;
      }
      dirty.current = false;
      const t = playhead.current;
      e.render(t, performer.run);
      snd?.sync(e.frame, playingRef.current && !document.hidden, performer.performing);
      paintHud(t);
      setChapter(chapterIndexAt(t));
      setEnding(t >= QUOTE_AT);
      if (momentRef.current !== performer.moment) {
        momentRef.current = performer.moment;
        setMoment(performer.moment);
        setShort(false);
      }
      const theirs = t >= CHAPTERS[CHAPTERS.length - 1].start && performer.took;
      if (theirs !== judged.current) {
        judged.current = theirs;
        setVerdict(theirs ? judge(performer.run) : null);
      }
    };

    (async () => {
      try {
        const [{ createEngine }, { createAudio }] = await Promise.all([import('./engine'), import('./audio')]);
        if (dead || !canvasRef.current) return;
        // Sound first: it renders its grains up front, and doing that later would stutter the opening.
        try {
          snd = audio.current = createAudio(getAudioContext());
          snd.setMuted(mutedRef.current);
        } catch {
          // No audio on this device: the film still plays.
        }
        const phone = window.matchMedia(PHONE_QUERY).matches;
        const tier: Tier = phone || (navigator.hardwareConcurrency ?? 8) <= 4 ? 'low' : 'high';
        if (tier === 'low') sharpness.current = 1.5;
        made = await createEngine({
          canvas: canvasRef.current,
          tier,
          reduced: reducedRef.current,
          signal: abort.signal,
          onProgress: (k) => !dead && setProgress(k),
        });
        if (dead) return made.dispose();
        engine.current = made;
        if (reducedRef.current) playhead.current = CHAPTERS[0].still;
        layout();
        setReady(true);
        if (!reducedRef.current) setPlay(true);
        raf = requestAnimationFrame(loop);
        if (process.env.NODE_ENV !== 'production') {
          const api = {
            ready: true,
            engine: made,
            seek: (t: number) => {
              setPlay(false);
              momentRef.current = null;
              playhead.current = t;
              dirty.current = true;
            },
            time: () => playhead.current,
            run: (change: Partial<Run>) => {
              performer.force(change);
              dirty.current = true;
            },
            stats: made.stats,
            performer,
            go: (t: number) => {
              performer.seek(t);
              playhead.current = t;
              setPlay(true);
            },
          };
          (window as unknown as { __espresso: typeof api }).__espresso = api;
        }
      } catch (err) {
        made?.dispose();
        if (dead) return;
        console.error('espresso film', err);
        failRef.current();
      }
    })();

    const onLost = (e: Event) => {
      e.preventDefault();
      if (!dead) failRef.current();
    };
    const canvas = canvasRef.current;
    canvas?.addEventListener('webglcontextlost', onLost);

    // A hidden tab stops drawing, so nothing would tell the grinder to hush.
    const onHide = () => {
      if (document.hidden && engine.current) snd?.sync(engine.current.frame, false);
    };
    document.addEventListener('visibilitychange', onHide);

    return () => {
      dead = true;
      abort.abort();
      document.removeEventListener('visibilitychange', onHide);
      cancelAnimationFrame(raf);
      canvas?.removeEventListener('webglcontextlost', onLost);
      snd?.dispose();
      audio.current = null;
      engine.current = null;
      made?.dispose();
    };
  }, [layout, paintHud, performer, setPlay]);

  // The caption card changes height with each chapter, and the film refits around it.
  useEffect(() => {
    layout();
    const ro = new ResizeObserver(layout);
    if (cardRef.current) ro.observe(cardRef.current);
    window.addEventListener('resize', layout);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', layout);
    };
  }, [layout]);

  // Start on the transport, so Space pauses. Takeover's default is the way home, where it would close the film.
  const mainButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (ready) mainButton.current?.focus({ preventScroll: true });
  }, [ready]);

  useEffect(layout, [layout, moment]);

  // At the paddle, Space and Enter should stop the shot, not pause the film.
  useEffect(() => {
    if (moment !== 'stop') return;
    const back = mainButton.current;
    handsRef.current?.focusStop();
    return () => back?.focus({ preventScroll: true });
  }, [moment]);

  /* ---- Transport ---- */
  const seek = useCallback((t: number) => {
    playhead.current = Math.max(0, Math.min(DURATION, t));
    performer.seek(playhead.current);
    setChoice({ grind: performer.run.grind, stirred: performer.run.stirred });
    dirty.current = true;
  }, [performer]);

  const goTo = useCallback(
    (i: number) => {
      const c = CHAPTERS[Math.max(0, Math.min(CHAPTERS.length - 1, i))];
      if (!reducedRef.current) {
        seek(c.start);
        return;
      }
      setDip(true);
      seek(c.still);
      setTimeout(() => setDip(false), 120);
    },
    [seek]
  );

  const prev = useCallback(() => {
    const i = chapterIndexAt(playhead.current);
    // Like a music player: back restarts the chapter first, then goes to the one before.
    goTo(!reducedRef.current && playhead.current - CHAPTERS[i].start > 1.5 ? i : i - 1);
  }, [goTo]);
  const next = useCallback(() => goTo(chapterIndexAt(playhead.current) + 1), [goTo]);

  const toggle = useCallback(() => {
    if (!playingRef.current && playhead.current >= DURATION) seek(0);
    wakeAudio();
    setPlay(!playingRef.current);
  }, [seek, setPlay]);

  const toggleSound = () => {
    const m = !mutedRef.current;
    mutedRef.current = m;
    setMuted(m);
    audio.current?.setMuted(m);
    if (!m) wakeAudio();
  };

  const replay = () => {
    onReplay?.();
    performer.restart(true);
    setChoice({ grind: 'right', stirred: true });
    wakeAudio();
    // This button is about to unmount: keep the keyboard inside the film.
    mainButton.current?.focus({ preventScroll: true });
    if (reducedRef.current) goTo(0);
    else {
      seek(0);
      setPlay(true);
    }
  };

  useEffect(() => {
    if (covered) return;
    const onKey = (e: KeyboardEvent) => {
      // Takeover hears Escape only while focus is inside it, and pressing the canvas drops focus.
      if (e.key === 'Escape' && !hudRef.current?.parentElement?.contains(document.activeElement)) {
        onClose();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement;
      const slider = el === scrubRef.current;
      const turn = performer.moment;
      if (turn && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        setPlay(true);
        wakeAudio();
        if (turn === 'tamp') {
          if (e.key === 'ArrowDown') performer.press((performer.run.press ?? 0) / 15 + (e.repeat ? 0.05 : 0.12));
        } else if (!e.repeat) {
          const at = performer.lever;
          performer.paddle(e.key === 'ArrowUp' ? (at < 3 ? 3 : 9) : at > 3 ? 3 : 0);
          performer.release();
        }
      } else if (e.key === ' ' && turn === 'stop' && el.tagName !== 'BUTTON') {
        e.preventDefault();
        performer.stop();
      } else if (e.key === ' ' && el.tagName !== 'BUTTON' && !reducedRef.current) {
        e.preventDefault();
        toggle();
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const d = e.key === 'ArrowRight' ? 1 : -1;
        if (slider && !reducedRef.current) seek(playhead.current + d);
        else if (d > 0) next();
        else prev();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' && performer.moment === 'tamp') setShort(performer.release());
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [covered, next, onClose, performer, prev, seek, setPlay, toggle]);

  /* ---- Scrubbing ---- */
  const scrubTo = (clientX: number) => {
    // Segments have gaps, so find the one under the pointer rather than using one long ratio.
    const segs = scrubRef.current?.children;
    if (!segs) return;
    for (let i = 0; i < CHAPTERS.length; i++) {
      const r = segs[i].getBoundingClientRect();
      if (clientX <= r.right + 2 || i === CHAPTERS.length - 1) {
        const end = CHAPTERS[i + 1]?.start ?? DURATION;
        if (reducedRef.current) {
          if (chapterIndexAt(playhead.current) !== i) goTo(i);
        } else seek(CHAPTERS[i].start + clamp01((clientX - r.left) / r.width) * (end - CHAPTERS[i].start - 0.001));
        return;
      }
    }
  };
  const wasPlaying = useRef(false);
  const scrubProps = {
    onPointerDown: (e: React.PointerEvent) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      wasPlaying.current = playingRef.current;
      playingRef.current = false;
      scrubTo(e.clientX);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) scrubTo(e.clientX);
    },
    onLostPointerCapture: () => {
      playingRef.current = wasPlaying.current;
    },
  };

  /* ---- Their turn: the same drag works on the gauge and anywhere on the scene ---- */
  const pull = useRef<{ id: number; y: number; from: number } | null>(null);
  const pullProps = {
    onPointerDown: (e: React.PointerEvent) => {
      if (pull.current || !performer.moment) return;
      wakeAudio();
      setPlay(true);
      e.currentTarget.setPointerCapture(e.pointerId);
      pull.current = { id: e.pointerId, y: e.clientY, from: performer.moment === 'tamp' ? 0 : performer.lever };
      performer.hold();
      setShort(false);
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = pull.current;
      if (!d || d.id !== e.pointerId) return;
      // A comfortable thumb's travel, whatever the screen.
      const span = Math.max(130, Math.min(260, freeRect.current.h * 0.34));
      const k = (e.clientY - d.y) / span;
      if (performer.moment === 'tamp') performer.press(k);
      else performer.paddle(Math.max(0, Math.min(9, d.from - k * 9)));
    },
    onLostPointerCapture: () => {
      pull.current = null;
      setShort(performer.release());
    },
  };

  /* ---- Drag the scene to look around ---- */
  const lookProps = {
    onPointerDown: (e: React.PointerEvent) => {
      if (drag.current) return;
      wakeAudio();
      e.currentTarget.setPointerCapture(e.pointerId);
      const o = orbitGoal.current;
      drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, az: o.az, el: o.el };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      const soft = (v: number, max: number) => max * Math.tanh(v / max);
      orbitGoal.current = {
        az: soft(d.az - (e.clientX - d.x) * 0.16, 38),
        el: soft(d.el + (e.clientY - d.y) * 0.12, 16),
      };
    },
    onLostPointerCapture: () => {
      drag.current = null;
      orbitGoal.current = { az: 0, el: 0 };
    },
  };

  // What a drag on the scene means is settled when the finger lands: pushing the
  // paddle past 5 bar ends that turn, and the rest of the same drag still counts.
  const sceneProps = {
    onPointerDown: (e: React.PointerEvent) => (performer.moment && performer.moment !== 'stop' ? pullProps : lookProps).onPointerDown(e),
    onPointerMove: (e: React.PointerEvent) => (pull.current ? pullProps : lookProps).onPointerMove(e),
    onLostPointerCapture: () => (pull.current ? pullProps : lookProps).onLostPointerCapture(),
  };
  const said = verdict ? STOIC_QUOTES.find((q) => q.text === verdict.quote) ?? quote : quote;
  const pickGrind = (g: Grind) => {
    performer.grind(g);
    setChoice((c) => ({ ...c, grind: g }));
    dirty.current = true;
  };
  const skipStir = () => {
    seek(CHAPTERS.find((c) => c.id === 'level')!.start);
    performer.skipStir();
    setChoice((c) => ({ ...c, stirred: false }));
    mainButton.current?.focus({ preventScroll: true });
  };

  const id = CHAPTERS[chapter].id;
  const copy = COPY[id];
  const shot = id === 'preinfuse' || id === 'extract';

  return (
    <Takeover open onClose={onClose} labelledBy="espresso-film-title" className={`${styles.overlay} ${ready ? styles.ready : ''}`}>
      <h2 id="espresso-film-title" className={styles.srOnly}>
        {UI.film}
      </h2>
      <p className={styles.srOnly}>{UI.description}</p>
      <canvas ref={canvasRef} className={`${styles.canvas} ${dip ? styles.dip : ''}`} aria-hidden="true" {...sceneProps} />

      <HomeMark pinned onClick={onClose} className={styles.mark} />

      <div className={styles.hud} ref={hudRef}>
        {!ready && (
          <div className={styles.loading} role="status">
            {UI.loading}
            <div className={styles.loadTrack}>
              <div className={styles.loadFill} style={{ transform: `scaleX(${progress})` }} />
            </div>
          </div>
        )}

        <svg className={styles.lines} aria-hidden="true">
          {[0, 1].map((i) => (
            <g key={i} ref={(el) => { lineRefs.current[i] = el; }} style={{ opacity: 0 }}>
              <line />
              <line />
              <circle r="4" />
            </g>
          ))}
        </svg>
        {[0, 1].map((i) => (
          <div key={i} ref={(el) => { calloutRefs.current[i] = el; }} className={styles.callout} aria-hidden="true" />
        ))}

        <div className={styles.corner} ref={cornerRef}>
          <MenuButton onClick={onMenu} className={styles.menu} />
          {/* The stills of reduced motion have no sound to turn on. */}
          {!reduced && (
            <button type="button" className={styles.round} onClick={toggleSound} aria-label={muted ? UI.soundOn : UI.soundOff}>
              <Icon name={muted ? 'muted' : 'sound'} />
            </button>
          )}
          <button type="button" className={styles.round} onClick={onClose} aria-label={UI.close}>
            <Icon name="close" />
          </button>
        </div>
        {ready && !reduced && id === CHAPTERS[0].id && <div className={styles.hint}>{UI.dragHint}</div>}

        <div className={`${styles.card} ${ending ? styles.ending : ''} ${verdict ? styles.judged : ''}`} ref={cardRef} aria-live="polite" style={{ visibility: ready ? 'visible' : 'hidden' }}>
          <div key={id} className={styles.beat}>
            <h3 className={styles.title}>{verdict?.title ?? copy.title}</h3>
            <p className={styles.body}>{verdict?.line ?? copy.body}</p>
            {id === 'served' && (verdict ? <Result v={verdict} /> : <Ratio />)}
            {id === 'grind' && !reduced && (
              <div className={styles.choices} role="radiogroup" aria-label={HANDS.grindLabel}>
                {(['coarse', 'right', 'fine'] as const).map((g) => (
                  <button key={g} type="button" role="radio" aria-checked={choice.grind === g} className={styles.choice} onClick={() => pickGrind(g)}>
                    {HANDS.grinds[g]}
                  </button>
                ))}
              </div>
            )}
            {id === 'stir' && !reduced && (
              <div className={styles.choices}>
                <button type="button" className={styles.choice} onClick={skipStir}>
                  {HANDS.skip}
                </button>
              </div>
            )}
          </div>
          {shot && (
            <div className={styles.beat} aria-hidden="true">
              <PressureCurve dot={curveDot} line={curveLine} book={curveBook} end={curveEnd} />
              <div className={styles.figures}>
                {(['bar', 'sec', 'gram'] as const).map((k) => (
                  <div className={styles.figure} key={k}>
                    <b ref={(el) => { figRefs.current[k] = el; }}>0.0</b>
                    <span>{k === 'gram' ? 'g' : k}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {ending && said && (
            <blockquote className={styles.quote}>
              <p>&ldquo;{said.text}&rdquo;</p>
              <cite>{said.author}</cite>
              <div className={styles.actions}>
                <button type="button" className={`${styles.action} ${styles.primary}`} onClick={replay}>
                  {verdict || reduced ? UI.replay : HANDS.own}
                </button>
                <button type="button" className={styles.action} onClick={onClose}>
                  {UI.back}
                </button>
              </div>
            </blockquote>
          )}
        </div>

        {moment && (
          <HandsOn
            ref={handsRef}
            moment={moment}
            short={short}
            performer={performer}
            drag={pullProps}
            onStop={() => performer.stop()}
            onWatch={() => {
              performer.watch();
              setPlay(true);
            }}
          />
        )}

        <div className={styles.controls} ref={controlsRef} style={{ visibility: ready ? 'visible' : 'hidden' }}>
          <button type="button" className={styles.round} onClick={prev} aria-label={UI.prev}>
            <Icon name="prev" />
          </button>
          {!reduced && (
            <button type="button" ref={mainButton} className={styles.round} onClick={toggle} aria-label={playing ? UI.pause : UI.play}>
              <Icon name={playing ? 'pause' : 'play'} />
            </button>
          )}
          <button type="button" ref={reduced ? mainButton : undefined} className={styles.round} onClick={next} aria-label={UI.next}>
            <Icon name="next" />
          </button>
          <div
            ref={scrubRef}
            className={styles.scrub}
            role="slider"
            tabIndex={0}
            aria-label={UI.film}
            aria-valuemin={0}
            aria-valuemax={DURATION}
            aria-valuenow={0}
            aria-valuetext={copy.title}
            {...scrubProps}
          >
            {CHAPTERS.map((c, i) => (
              <div key={c.id} className={styles.seg} style={{ flexGrow: (CHAPTERS[i + 1]?.start ?? DURATION) - c.start, flexBasis: 0 }}>
                <div className={styles.fill} ref={(el) => { fillRefs.current[i] = el; }} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </Takeover>
  );
}

/** iOS suspends audio on a call or an app switch; any press on the transport brings it back. */
function wakeAudio() {
  try {
    const ctx = getAudioContext();
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  } catch {
    // No audio on this device.
  }
}

/* ---- Pressure against time, the whole idea in one line ---- */

const CW = 280;
const CH = 74;
const SHOT_END = BOOK.stopSec;
const curvePoint = (sec: number, bar: number, span = SHOT_END): [number, number] => [(sec / span) * CW, CH - (bar / 9.6) * (CH - 8)];

/** Traced from the pressure the needle follows, so the chart can't disagree with the gauge. */
function trace(run: Run, to: number, span: number): string {
  const shot = shotOf(run);
  const p: string[] = [];
  for (let sec = 0; ; sec = Math.min(to, sec + 0.4)) {
    const [x, y] = curvePoint(sec, shot.at(sec).bar, span);
    p.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    if (sec >= to) return p.join(' ');
  }
}

interface CurveProps {
  dot: React.Ref<SVGCircleElement>;
  line: React.Ref<SVGPolylineElement>;
  book: React.Ref<SVGPolylineElement>;
  end: React.Ref<SVGTextElement>;
}

/** Grey is the recipe, orange is this shot. */
function PressureCurve({ dot, line, book, end }: CurveProps) {
  const [x3, y3] = curvePoint(2.4, 3);
  const [x9, y9] = curvePoint(14, 9);
  return (
    <svg className={styles.curve} viewBox={`0 -8 ${CW} ${CH + 26}`}>
      <line x1="0" x2={CW} y1={CH} y2={CH} stroke="var(--reel-rule)" />
      <polyline ref={book} fill="none" stroke="rgba(42,37,31,0.22)" strokeWidth="2.5" strokeLinejoin="round" />
      <polyline ref={line} fill="none" stroke="var(--accent-orange)" strokeWidth="3" strokeLinejoin="round" />
      <text x={x3} y={y3 - 8}>3 bar</text>
      <text x={x9} y={y9 + 18}>9 bar</text>
      <text x="0" y={CH + 15}>0 s</text>
      <text ref={end} x={CW} y={CH + 15} textAnchor="end">28 s</text>
      <circle ref={dot} r="5" cx="0" cy={CH} fill="var(--accent-orange)" stroke="var(--note-paper)" strokeWidth="2" />
    </svg>
  );
}

/** Their numbers, and the glass seen from the side: volume lies, weight doesn't. */
function Result({ v }: { v: Verdict }) {
  const ml = v.coffeeMl + v.cremaMl;
  return (
    <div className={styles.result}>
      <dl className={styles.facts}>
        {([[`${v.kg}`, 'kg tamp'], [`${v.sec}`, 'sec'], [v.grams.toFixed(1), 'g out']] as const).map(([n, unit]) => (
          <div key={unit}>
            <dt>{unit}</dt>
            <dd>{n}</dd>
          </div>
        ))}
      </dl>
      <div className={styles.split} role="img" aria-label={`${v.coffeeMl.toFixed(0)} ml of coffee and ${v.cremaMl.toFixed(0)} ml of crema`}>
        <div style={{ flexGrow: v.coffeeMl, background: 'var(--accent-coffee)' }} />
        <div style={{ flexGrow: v.cremaMl, background: '#c98a45' }} />
      </div>
      <div className={styles.splitKey} aria-hidden="true">
        <span>{v.coffeeMl.toFixed(0)} ml coffee</span>
        <span>{v.cremaMl.toFixed(0)} ml crema</span>
      </div>
      <span className={styles.srOnly}>{ml.toFixed(0)} ml in all.</span>
    </div>
  );
}

function Ratio() {
  return (
    <div className={styles.ratio}>
      <div className={styles.ratioRow}>
        <div className={styles.ratioBar} style={{ width: '32%', background: 'var(--accent-coffee)' }} />
        18 g in
      </div>
      <div className={styles.ratioRow}>
        <div className={styles.ratioBar} style={{ width: '64%', background: 'var(--accent-orange)' }} />
        36 g out
      </div>
    </div>
  );
}

const PATHS: Record<string, React.ReactNode> = {
  play: <path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none" />,
  pause: <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" stroke="none" />,
  prev: <path d="M15 5l-7 7 7 7" />,
  next: <path d="M9 5l7 7-7 7" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  sound: <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 010 6M18 6.5a7.6 7.6 0 010 11" />,
  muted: <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5" />,
};

function Icon({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}
