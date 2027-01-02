# rohanpradyumna.com

An interactive sticker-board portfolio. Drag stickers around, swipe through cards, tap things to hear sounds, read the blog.

**Live:** https://rohanpradyumna.com

## Stack

- Next.js 16 (Turbopack) + React 19 + TypeScript
- framer-motion for drag and animation
- Markdown blog with native `/blog/[slug]` route + per-post share cards
- Deployed on Vercel

## Local dev

```bash
cd react-portfolio
npm install
npm run dev
```

The app lives entirely inside `react-portfolio/`. See `CLAUDE.md` for architecture notes.

## Tests

From `react-portfolio/`:

```bash
npm test                                     # logic, in seconds
npx playwright install chromium webkit       # once
npm run test:e2e                             # build, then every browser test, mostly at phone size
npx playwright test home --project=phone-webkit   # one file in one browser, against the last build
E2E_BASE_URL=https://... npm run test:e2e:smoke   # the read-only few, against a live site
```

The browser tests are in `react-portfolio/e2e/`, in Chromium and WebKit (Safari's engine). They start their own server on port 3941 with the AI key and database left out, and The Council's answers are always pretend. `E2E_PORT` and `E2E_WORKERS` change the port and how many browsers run at once. A new page goes in `PAGES` in `e2e/support.ts`, which puts it through the loading, layout, large text, accessibility and link checks; a new menu entry goes in `MENU` beside it. One test is known to fail: the Council introduction at twice the text size, whose layout is worked out from the screen and not from its words.

## Deploy

From `react-portfolio/`: `vercel --prod --yes`.
