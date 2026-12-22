import type { FrameState } from './types';

export interface Callout {
  /** Name of an anchor exposed by one of the parts. */
  anchor: string;
  text: string | ((f: Readonly<FrameState>) => string);
  from: number;
  to: number;
  /** Higher wins when a narrow screen has room for only one. */
  priority: number;
  /** Only for shots that went this way. */
  when?: (f: Readonly<FrameState>) => boolean;
}

export interface ChapterCopy {
  id: string;
  title: string;
  body: string;
  callouts: Callout[];
}

/*
 * Every window sits inside one camera shot, after the move has settled and
 * before the next one begins. Two callouts share the screen only if they come
 * and go together, so neither label has to jump when the other leaves.
 */
export const COPY: Record<string, ChapterCopy> = {
  bean: {
    id: 'bean',
    title: 'One bean',
    body: 'Every espresso starts here. One bean, about an eighth of a gram.',
    callouts: [],
  },
  dose: {
    id: 'dose',
    title: 'Eighteen grams',
    body: 'I weigh out 18 grams, about 135 beans. Same number every morning.',
    callouts: [{ anchor: 'scaleDisplay', text: (f) => `${Math.round((f.beansG / 18) * 135)} beans`, from: 8.4, to: 13.7, priority: 1 }],
  },
  grind: {
    id: 'grind',
    title: 'Ground fine',
    body: 'Two burrs crush the beans, then cut them finer. Too coarse and the water rushes through. Too fine and it stalls.',
    callouts: [
      { anchor: 'burrTop', text: 'crushed up here', from: 17.5, to: 18.9, priority: 1 },
      { anchor: 'burrExit', text: '200 to 400 microns by here', from: 19.05, to: 20.6, priority: 1 },
    ],
  },
  stir: {
    id: 'stir',
    title: 'Stirred',
    body: "Grounds fall in clumps, and water always finds the gaps between them. A few thin needles fix that. It's called WDT.",
    callouts: [
      { anchor: 'pinchGrip', text: 'hold it like a pencil', from: 27.2, to: 29.3, priority: 1 },
      { anchor: 'needleTips', text: 'all the way to the bottom', from: 29.9, to: 31.6, priority: 1 },
    ],
  },
  level: {
    id: 'level',
    title: 'Leveled',
    body: 'A couple of slow turns, resting on the rim. Now the bed is the same depth everywhere.',
    callouts: [{ anchor: 'levelFlange', text: 'the rim sets the depth', from: 35.1, to: 37.4, priority: 1 }],
  },
  tamp: {
    id: 'tamp',
    title: 'Tamped',
    body: 'Straight down, once, about 15 kilos. Being level matters more than being strong. Then a light quarter turn to finish.',
    callouts: [
      { anchor: 'elbow', text: 'elbow at 90 degrees', from: 39, to: 40.95, priority: 2 },
      { anchor: 'wrist', text: 'wrist straight', from: 39, to: 40.95, priority: 1 },
      { anchor: 'fingertips', text: 'fingertips feel for level', from: 41.1, to: 42.35, priority: 1 },
      { anchor: 'tamperBase', text: (f) => `${Math.round(f.forceKg)} kg`, from: 42.4, to: 44.4, priority: 1 },
    ],
  },
  screen: {
    id: 'screen',
    title: 'The puck screen',
    body: 'A thin steel mesh goes on top. It spreads the water and keeps the machine cleaner.',
    callouts: [{ anchor: 'screenEdge', text: '1.7 mm of steel mesh', from: 50.5, to: 52.9, priority: 1 }],
  },
  lock: {
    id: 'lock',
    title: 'Locked in',
    body: 'In at 45 degrees, up, then turn until the handle points at me. Snug, not forced.',
    callouts: [
      { anchor: 'lug', text: 'in at 45 degrees', from: 57.3, to: 58.8, priority: 1 },
      { anchor: 'handleEnd', text: 'square to the machine', from: 59.4, to: 60.7, priority: 1 },
    ],
  },
  preinfuse: {
    id: 'preinfuse',
    title: 'Pre-infusion',
    body: 'First, a gentle soak. Water at 93°C and 3 bar for 7 seconds, so the whole puck is wet before the real push.',
    callouts: [
      { anchor: 'gauge3', text: 'pre-infusion, 3 bar', from: 63.5, to: 65.25, priority: 1 },
      { anchor: 'wetFront', text: 'water soaking down', from: 66.2, to: 69.9, priority: 1, when: (f) => f.channel < 0.2 },
      { anchor: 'channel', text: 'the water found a gap', from: 66.6, to: 69.9, priority: 1, when: (f) => f.channel >= 0.2 },
    ],
  },
  extract: {
    id: 'extract',
    title: 'Nine bar',
    body: 'Now the real pressure. At 9 bar, the water pushes about sixteen times harder than I did.',
    callouts: [
      { anchor: 'gauge9', text: 'extraction, 9 bar', from: 71.1, to: 72.35, priority: 1 },
      { anchor: 'basketUnder', text: 'first drops, then one stream', from: 72.6, to: 75.8, priority: 1, when: (f) => f.channel < 0.2 },
      { anchor: 'wetFront', text: 'no gaps, so it flows evenly', from: 77, to: 79.5, priority: 1, when: (f) => f.channel < 0.1 },
      { anchor: 'jet', text: 'spraying from the gap', from: 72.6, to: 75.8, priority: 1, when: (f) => f.channel >= 0.2 },
      { anchor: 'channel', text: 'the water found a gap', from: 77, to: 79.5, priority: 1, when: (f) => f.channel >= 0.2 },
      {
        anchor: 'shotDisplay',
        text: (f) => (f.yieldG < 35.95 ? 'I stop at 36 g' : `${f.yieldG.toFixed(0)} g out, a 1:${f.yieldG < 37.8 ? 2 : (f.yieldG / 18).toFixed(1)} ratio`),
        from: 80.7, to: 85.95, priority: 1,
      },
    ],
  },
  crema: {
    id: 'crema',
    title: 'Crema',
    body: "The gold part is foam, about half as heavy as coffee. It makes the glass read high, but it can't fool the scale. That's why I weigh the shot.",
    callouts: [
      { anchor: 'cremaLayer', text: (f) => `${f.cremaMl.toFixed(0)} ml of crema`, from: 87.2, to: 90.2, priority: 2 },
      { anchor: 'coffeeLayer', text: (f) => `${f.coffeeMl.toFixed(0)} ml of coffee`, from: 87.2, to: 90.2, priority: 1 },
    ],
  },
  served: {
    id: 'served',
    title: 'One to two',
    body: "18 grams in, 36 grams out, 28 seconds. That's a 1:2 ratio, and that's how an espresso is born.",
    callouts: [],
  },
};

export const UI = {
  play: 'Play',
  pause: 'Pause',
  prev: 'Previous step',
  next: 'Next step',
  soundOn: 'Turn sound on',
  soundOff: 'Turn sound off',
  close: 'Close',
  replay: 'brew again',
  back: 'back to the board',
  loading: 'warming up the machine',
  dragHint: 'drag to look around',
  film: 'How an espresso is made',
  description:
    'A short 3D film, under two minutes, that follows one coffee bean to a finished espresso. 18 grams of beans are weighed and ground, then the grounds are stirred with thin needles, leveled, and tamped once with about 15 kilos. A steel puck screen goes on top and the handle locks into a red machine. A cutaway shows pre-infusion at 3 bar for 7 seconds, then the pour at 9 bar. After 28 seconds there are 36 grams in a measuring beaker, a 1:2 ratio, about 6 ml of it crema, and it is poured into a cup. At three points you can take over: press the tamper with the down arrow, open the paddle with the up arrow, and stop the shot at 36 grams. Leave it alone and it carries on by itself. The film ends on a quote. Use the step buttons to move through it at your own pace.',
};

/** What the film says when it is the visitor's turn. */
export const HANDS = {
  tamp: 'Drag down to tamp',
  tampMore: 'A bit harder, to 15 kg',
  soak: 'Drag up to 3 bar',
  push: 'Let it soak at 3',
  pushNow: 'Now up to 9 bar',
  stop: 'Stop at 36',
  stopButton: 'stop',
  watch: 'just watch',
  tampLabel: 'Tamp pressure, in kilos',
  paddleLabel: 'Paddle, in bar',
  grindLabel: 'Grind size',
  grinds: { coarse: 'too coarse', right: 'right', fine: 'too fine' },
  skip: 'skip this step',
  own: 'pull your own',
};
