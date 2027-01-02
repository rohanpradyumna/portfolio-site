# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository layout

The portfolio is a **Next.js 16 + React 19 + TypeScript** app inside `react-portfolio/`. That subdirectory is the entire project — it has its own `package.json`, `next.config.ts`, and Vercel link.

**Live:** https://rohanpradyumna.com

## Commands

All commands run from inside `react-portfolio/`:

```bash
cd react-portfolio
npm run dev      # next dev (Turbopack) — http://localhost:3000
npm run build    # next build
npm run start    # serve production build
npm run lint     # eslint (flat config: core-web-vitals + typescript)
npx tsc --noEmit # typecheck
npm test         # vitest: pure logic only (council, phone steps)
npm run test:e2e # build, then Playwright: the site on phones, in Chromium and WebKit (e2e/)
```

The unit tests cover pure logic; the browser tests in `e2e/` cover what a phone visitor can do, and check every page's layout, text at 200% and accessibility. A new page goes in `PAGES` in `e2e/support.ts`. The Council is always mocked there: never let a test reach the real API. Still verify anything visual in a browser (often via the Playwright MCP tools), alongside `tsc --noEmit`.

Deploy is manual, run from the **repo root** (not `react-portfolio/`): `vercel --prod --yes`. The linked Vercel project's Root Directory setting is `react-portfolio`, so invoking the CLI from inside that folder doubles the path and fails ("...react-portfolio/react-portfolio does not exist"). The `.vercel` project link lives at the repo root for this reason. Do this only when explicitly asked.

## CRITICAL: This is not the Next.js you know

`react-portfolio/AGENTS.md` warns that Next.js **16.2.6** has breaking changes from older versions — APIs, conventions, and file structure may differ from training data. **Before writing Next.js framework code (routing, config, fonts, metadata, etc.), read the relevant guide in `react-portfolio/node_modules/next/dist/docs/`.** Heed deprecation notices.

## Architecture (the big picture)

The hard part of this codebase is the **layout/scaling system**. It is non-obvious and spread across several files that must be understood together.

### Fixed design canvas + uniform scale (the core idea)

Everything desktop is laid out **once** in a fixed `DESIGN_W × DESIGN_H = 1440 × 900` coordinate space (constants in `src/hooks/useDimensions.ts`). The whole board is then **uniformly CSS-transform-scaled** to fit the viewport by `src/components/layouts/Stage.tsx`. This replaced an older per-element width-scaling approach that distorted the layout on large monitors. Consequences:

- Sticker positions/sizes are **viewport-independent** — never make them depend on `dims`. `useResponsive().scale` is `1` and `s()`/`d()` are identity on desktop; they exist mostly to mirror the original code's structure.
- `Stage` computes `scale = clamp(min((vw-2·MARGIN)/box.w, (vh-2·MARGIN)/box.h), STAGE_MIN_SCALE, STAGE_MAX_SCALE)` and translates so the **hub center** (design 720,450; the hub is the card deck with the work doors under it) lands at the viewport center. The fit box is built **symmetric about that center** in `page.tsx` so the cluster is balanced left/right. `STAGE_MAX_SCALE` (currently 1.4) caps growth on big monitors so the board gains margin instead of "buffing up."

### Drag must track the cursor 1:1 under the scaled Stage

framer-motion does **NOT** auto-compensate for a plain-CSS-transformed ancestor. Without help a sticker moves `cursorDelta` in design space → renders as `cursorDelta × scale` on screen and outruns the cursor. `Stage` fixes this with `MotionConfig transformPagePoint={p => ({x: p.x/scale, y: p.y/scale})}`, scoped to the Stage subtree. **Do not** add a second transformPagePoint correction anywhere inside the Stage — it double-corrects and breaks dragging.

### Where things render (and what's inside vs outside the Stage)

`src/app/page.tsx` (`Home`) is the single orchestrator. It owns all modal state, computes orbital positions, and decides mobile vs desktop:

- **Desktop:** `<Stage>` holds `<WorkDoors/>`, `<DesktopStickers/>` and `<CardStack/>`, all scaled together.
- **Phones** (`PHONE_QUERY`): `<PocketHome/>`, then the same `<WorkDoors/>` as two plain words at the foot of the page. `Stage.module.css` drops the transform and the children flow.
- `useLayout()` says which to render. The server sends both the phone homepage and the card deck, and CSS hides the wrong one, so the first paint is already right and search engines get all the text. Don't size anything shared from `isMobile` in JS, or that flash comes back.
- **Modals are siblings of `<main>`, OUTSIDE the Stage** — so they render at true viewport scale and are unaffected by the board transform.

### Orbital layout + collision resolution

`src/utils/layoutEngine.ts`:
- `placeOrbital(angleDeg, distance, w, h, rot, config)` — distance is the gap **beyond the card edge** along an ellipse; reducing it pulls a sticker toward the card.
- `resolveCluster(items, obstacles, {pad})` — the active overlap resolver. Minimal-translation push-apart with **immovable obstacles** (the center card with the work doors under it, and the bottom-left coffee machine) and a weak spring back toward each sticker's orbital home, preserving the hand-placed feel. (`resolveOverlaps`/`resolveOverlapsSimple` are older, unused variants.)

In `page.tsx`, the `{ positions, bbox }` `useMemo` is the layout brain: it places the `raw` orbital array, applies a gentle radial `PULL` factor to tighten the cluster, resolves collisions against the hub (card deck + work doors) and coffee-machine obstacles, both defined in `src/components/layouts/board.ts`, and derives the symmetric `bbox` the Stage consumes.

### The phone homepage

`src/components/pocket/`: one thing at a time on empty paper. Each step is one object, its name, one line and one button. An earlier version put the whole board on a phone and was rejected as crowded, so before adding anything, take something away.

- **Steps** are in `steps.tsx` (`STEPS`), and where they lead comes from the menu's list. Art is shared with the desktop stickers (`EmailArt`, `FolderArt`, `WheelArt`).
- **Two actions, kept apart:** the solid button (or tapping the object) opens what is shown; `back / next` in the row below, a swipe or the arrow keys change step.
- **Place** (`step.ts`) lives in `sessionStorage`, never in the history: coming back from a page lands on the step you left, and one Back leaves the site. `HOLD_PAINT` in `PocketHome.tsx` keeps step 1 from flashing first.
- **My story** is the card deck's copy (`data/cards.ts`) as one page. It and the menu use `Takeover` with `keepMounted`, so their text and links are in the page while closed.
- Type is in rem times `--pocket-u` (`globals.css`), which grows it on tablets. If large text doesn't fit, the page scrolls.
- Links to other places are in `data/links.ts`, shared with the desktop board.

### The phone menu

`src/components/menu/`: the same small "Menu" in the top right of every page on phones, opening the same sheet. Desktops don't have it: they get Experience and Projects beside the mark instead (`WorkLinks`, see below).

- **The list** is `PLACES` in `data/menu.ts`. A new page is one line there, then `npx vitest run staticMenu -u` to write it into `public/blog.html`, which has its own copy (`npm test` fails while the two differ).
- A new page adds `<WorkLinks />` and `<SiteMenu pinned />`, or `<SiteMenu />` inside a header row. The homepage, the hat rack and the espresso film share the homepage's own sheet instead, which opens over them: the film holds still while it is up.
- **`WorkLinks`** (`components/work/`) is the desktop's half: the work header's two links, on every page but the homepage, shown exactly where the menu isn't. They scroll away with the page so they never sit on its content. On The Council they are smaller, and go under the mark where the seats need the row. `blog.html` has its own copy, written by the same `staticMenu` test.
- What opens over the homepage has an address for the other pages: `/#story`, `/#hats`, `/#brew`.
- `useOverlayHistory` makes Back close a sheet rather than leave the page.

### Stickers

`src/components/stickers/base/Sticker.tsx` is the draggable base (framer-motion `motion.div`, `drag`, momentum, magnetic grid snap at `GRID_SIZE=140`, tap-vs-drag discrimination via a `hasMoved` ref, z-index bumped directly on the DOM node to avoid re-renders, Web Audio tap sound + haptics). Specialized stickers in `stickers/specialized/` wrap it (`ImageSticker`, `PhotoSticker`, `WordSticker`, plus interactive ones like `AirPodsSticker`→music, `CoffeeMachineSticker`→espresso film, `FolderSticker`→`/blog.html`).

### The work pages

`/experience` and `/projects` are real routes, built in `src/components/work/`. They are deliberately two different places: never let them share a card component.

- **Experience** (`ExperiencePage.tsx`, copy in `data/experience.ts`): company badges on lanyards, then a story per company. Professional roles only. Role ids are anchors (`/experience#nsp`), and the hat rack's receipts in `data/hats.ts` link to them (the Consulting hat's goes to `/consulting`).
- **Projects** (`ProjectsPage.tsx`, copy in `data/projects.ts`): a green cutting mat with cut pieces. Screenshots are 16:10 webp in `public/assets/projects/`. Only link public repositories.
- `WorkDoors.tsx` is the way in from the homepage: a lanyard badge and an offcut of the cutting mat (drawn in `DoorArt.tsx`), with the page name as their only text. The doors are real links, first in the DOM, and stickers are pushed clear of them.
- The board locks document scrolling; a page that should scroll normally puts `data-scroll-page` on its root (see `globals.css`).
- `/#brew` opens the espresso film on arrival. The hat rack uses the shared full-screen shell in `components/experience/Takeover.tsx`.

### The consulting page

`/consulting` (`src/components/consulting/`, copy in `data/consulting.ts`) is for people who might hire Rohan: three things, one real example, one email button. Keep it that short, and never add a client, result or price that isn't already public on the site. `CONSULTING` in `data/links.ts` is the homepage's way in.

### The espresso film

The coffee machine sticker opens `src/components/espresso/EspressoFilm.tsx`, a 106 second three.js film from bean to cup, full-screen and outside the Stage. three.js loads only when someone presses brew (`preloadEspresso`), and with no WebGL the visitor gets `StoicWisdomModal` instead.

- The picture is a pure function of `(time, run)`. `run.ts` holds what the visitor did (grind, stirring, tamp, paddle, when they stopped) and simulates the shot from it; `timeline.ts` turns that plus a second into a `FrameState`, and every file in `parts/` draws from the frame alone. Never keep state between frames, or scrubbing breaks. Draw the pour from `f.pourT`, not `f.t`.
- `perform.ts` decides whether the clock or the visitor is in charge: it holds the film at the tamp, the paddle and the stop, and carries on alone if nobody takes them. `HandsOn.tsx` is the gauge and prompt. `judge()` in `run.ts` writes the result card.
- Shots are in `camera.ts`, captions in `copy.ts`, the beaker's journey in `decant.ts`, sound cues in `parts/audio-cues.ts`. Moving an action in `timeline.ts` means checking all of them.
- 1 unit is 1 cm. In dev, `window.__espresso` exposes the clock, the engine and `run({ stirred: false })` to preview a ruined shot.

### Data, hooks, content

- Card stack copy lives in **`src/data/cards.ts`** (`CARDS`), not in `CardStack.tsx`. Roles in `data/experience.ts`, projects in `data/projects.ts`, stoic quotes in `data/quotes.ts`. Every card shares the tallest card's height, so one over-long card grows the whole deck: keep bullets to ~1-2 lines.
- The card deck (`src/components/cards/`): all cards stay mounted, and `deck.ts` works out each one's place from a single `turn` value, so going back is going forward in reverse. Never fade or unmount a card to move it. The real prev/next buttons sit still above the deck; the ones drawn on each card are only a picture.
- `src/hooks/useAudio.ts` — tap sounds (Web Audio) + the background song player (`/assets/believer.mp3`). `useDimensions.ts` — viewport tracking + `DESIGN_W/H` + `useResponsive`.
- Easter eggs: typing `ai` opens an AI showcase modal (key listener in `page.tsx`); the coffee machine plays the 3D espresso film and ends on a random stoic quote; the lego brick counts clicks.

## Writing / blog posts

Posts are plain Markdown in `react-portfolio/public/posts/<slug>.md` with a YAML-ish frontmatter block (`title`, `slug`, `date`, `tags`, `excerpt`, `published`). To publish a new post: (1) add the `<slug>.md` file, and (2) add a matching entry to `public/posts/index.json` (the list `blog.html` reads).

`/blog/:slug` is a **native Next.js route** at `src/app/blog/[slug]/page.tsx` — it parses the markdown with marked.js, generates per-post share cards via the colocated `opengraph-image.tsx`, and renders with the styles in `post.css`. The blog listing at `/blog.html` is still a static file in `public/`, in plain JavaScript with no libraries: keep it that way, phones feel it. The WRITING folder sticker's count badge is driven by a fetch of `index.json` in `page.tsx`, so the badge updates automatically when `index.json` grows.

Every post ends with the next one (`nextPost` in `lib/posts.ts`: by date, and round to the newest after the oldest) and "Email me", so there is nothing to link by hand.

The blog post page wraps its article in a `.postScroll` div (`position: fixed; inset: 0; overflow-y: auto`; plain page scroll on phones) so it scrolls independently of `globals.css`'s `overflow: hidden` on the body (which the sticker board needs).

## Design system

CSS custom properties live in `react-portfolio/src/styles/theme.css` / `globals.css`:
`--paper #fdfbf7`, `--ink #2a251f`, `--ink-secondary #6b5d52`, `--accent-orange #c4472a` (deep enough for white text at WCAG AA; don't brighten it back to `#e85d3a`), `--accent-blue`, `--accent-green`, `--accent-yellow`. Fonts: **Instrument Serif** (name/headings), **Geist** (body), **Geist Mono** (card copy/UI), loaded via `next/font` in `layout.tsx`.

Always reference fonts as `var(--font-serif)` / `var(--font-sans)` / `var(--font-mono)`, never by literal family name: `next/font` hashes the names, so `'Geist Mono'` silently falls back to a system font. Keep functional text (sticker labels, chrome) at 11px or larger.

## Fit every screen (default for everything we build)

Every page, takeover, sticker and component must fit whatever screen it opens on, without being asked. "Done" means it works at all of these, not just the one you built it on:

- **Phones:** 360x740, 390x844, 430x932. No horizontal scroll, 16px side gutters, tap targets at least 44px (grow the hit area with `::after` under `@media (pointer: coarse)` if the visual must stay small).
- **Phones on their side:** 844x390, 667x375. Wide but short: the main thing (the machine, the window, the card) must sit on the first screen, so compact the header and lay out in a row rather than a tall stack.
- **Tablet and small laptop:** 768x1024, 1024x768, 1280x800.
- **Desktops:** 1440x900, 1920x1080, 2560x1440. Big screens grow the composition in proportion (the board's `Stage`, `useCanvasFit`, or a page zoom like `/wheel`'s `usePageZoom`), never a small island in empty space. Cap the growth so it never looks blown up.

How:

- Use the shared queries in `src/utils/breakpoints.ts` (`PHONE_QUERY`, `WIDE_QUERY`) in JS, and spell out the same two queries in CSS. Never a width-only `max-width: 768px`: it sends landscape phones to the desktop layout.
- Lay out once at a design size and scale uniformly on wide screens; give phones their own flowing layout.
- When anything is scaled (transform or CSS `zoom`), compensate framer-motion drags with `MotionConfig transformPagePoint`, and keep text at 11px or more at the smallest scale.
- Verify with screenshots across the sizes above (Playwright, `isMobile`/`hasTouch` for phones) before calling it done.

## Conventions

- Components touching `window`, framer-motion, or audio must be `'use client'`.
- **Never use em dashes (—) in any user-facing copy, content, or comments.** Use a period, comma, colon, parentheses, or the middot separator (·) instead. This applies to card copy, modal text, project data, alt text, and prose everywhere. En dashes (–) in ranges should also be plain hyphens (-).
- Comments: sparing, and only for genuinely complex logic (e.g. the Stage scaling/drag math). Keep them explanatory of the *why*; humor is on-brand but optional.
- Path alias: `@/*` → `react-portfolio/src/*`.
