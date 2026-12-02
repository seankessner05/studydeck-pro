# New look and navigation: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn StudyDeck's three tabs + seven sub-tabs into four top tabs (Today, Practice, Learn, Library) with a class switcher and ⌘K, in the approved "v3" Night study look, without changing what any screen does.

**Architecture:** Restyle in place. The plain-JS modules in `public/js` keep their state and renderers; a new pure module `nav.js` maps the four tabs and their sub-screens onto the three existing views (`chat`, `notes`, `study` + `state.study.sub`). Colours are changed mostly by remapping Tailwind 4 theme tokens (`brand-*` → violet, `ink-*` → night), plus a small set of `sd-*` component classes. New libraries are npm packages served from `/vendor/*` like KaTeX, so the app stays offline.

**Tech Stack:** Node 24, Express 5, Tailwind 4 (`@tailwindcss/cli`), plain ES modules (no bundler), Vitest, Playwright. New: `lucide`, `@formkit/auto-animate`, `split.js`, `marked`, `dompurify`, `@fontsource-variable/inter`, `@fontsource/jetbrains-mono`.

**Spec:** `docs/specs/2026-12-01-new-look-and-navigation-design.md` (look reference: prototype v3, described in the spec's Visual system).

## Global Constraints

- No CDN or network requests: every script, style and font is served from this app (`/vendor/...`). CSP stays `script-src 'self'`, `font-src 'self' data:`.
- No new AI calls; no database or schema change; nothing under `notes/` or `data/` is read or written by this work.
- Dark is the default theme for a browser with no saved choice; a saved `localStorage.theme` is kept.
- Fonts: Inter (UI, tabular numbers) and JetBrains Mono (small uppercase labels, times, counts, badges, graph ticks). No serif.
- Dark colours: background `#080b16`; text `#e6e9f2` / `#b4bccd` / `#7c87a0`; accent `#8b5cf6` / `#a78bfa` / `#c4b5fd`; cyan `#22d3ee`; correct `#34d399`; warning/countdown `#fbbf24`; wrong `#fb7185`.
- Radius: cards 16–20px, controls 10–12px, badges 6px. At most one gradient "hero" card per screen.
- Writing: no emoji anywhere in the UI, no greetings, sentence case, numbered rows (01, 02…), graphs captioned "Figure N.", status labels in mono caps (VERIFIED, DONE, 12 MIN, WEAK).
- Motion 150–300ms; everything still and fully visible under `prefers-reduced-motion: reduce`.
- Accessibility: visible focus rings, 44px touch targets, text contrast ≥ 4.5:1 in both themes, icon-only buttons keep `aria-label`.
- Every existing unit and browser test passes at the end of every task; browser tests that name an old tab are updated in the same commit, never weakened or deleted.
- Work in `~/Documents/GitHub/studydeck-work` (branch `improve`); commit after each task; never push.

## Review Focus

1. **Switching tabs in the middle of a quiz, problem set or mock exam** must not lose the run; coming back shows the same question. (Test in Task 5.)
2. **Old or broken links** (`#/quiz` from before, `#/nope/x`, empty hash) open Today with no console error. (Tests in Tasks 4 and 5.)
3. **Offline**: clicking through all four tabs makes no request outside `localhost`. (Test in Task 1.)
4. **Light mode readability** after the violet remap: accent text on white must still pass 4.5:1. (Test in Task 2.)
5. **Phone width (375px)**: the header and sub-nav never cause sideways page scrolling on any tab. (Test in Task 5.)

---

### Task 1: Serve the new libraries and fonts from the app

**Files:**
- Create: `src/vendor.ts`
- Modify: `src/server.ts:128` (replace the single KaTeX `app.use` with `mountVendor(app)`), `package.json`
- Test: `tests/security.test.ts` (add cases next to the KaTeX ones), `e2e/study.e2e.ts`

**Interfaces:**
- Produces: `VENDOR: Record<string, string>` (URL segment → path under `node_modules`) and `mountVendor(app: Express): void` in `src/vendor.ts`. Served URLs later tasks use:
  - `/vendor/katex/...` (unchanged)
  - `/vendor/lucide/lucide.min.js` (from `lucide/dist/umd`)
  - `/vendor/auto-animate/index.mjs` (from `@formkit/auto-animate`)
  - `/vendor/split/split.es.js` (from `split.js/dist`)
  - `/vendor/marked/marked.esm.js` (from `marked/lib`)
  - `/vendor/dompurify/purify.es.mjs` (from `dompurify/dist`)
  - `/vendor/fonts/inter/index.css` (from `@fontsource-variable/inter`)
  - `/vendor/fonts/jetbrains-mono/500.css` (from `@fontsource/jetbrains-mono`)

- [ ] **Step 1:** `npm install --save-exact lucide @formkit/auto-animate split.js marked dompurify @fontsource-variable/inter @fontsource/jetbrains-mono`, then confirm each file listed above exists under `node_modules` (`ls`). If a package keeps its file elsewhere in the installed version, change only that `VENDOR` entry, not the URL.
- [ ] **Step 2: Write the failing tests** in `tests/security.test.ts`, using the existing `raw()` helper:
  - `"serves every vendor file the page uses"`: each URL above returns 200; `.js`/`.mjs` with a JavaScript content type, `.css` with `text/css`.
  - `"vendor folders don't list or escape"`: `GET /vendor/lucide/` → 404; `GET /vendor/marked/..%2Fpackage.json` → not 200.
- [ ] **Step 3:** Run `npx vitest run tests/security.test.ts`. Expected: the new cases FAIL (404).
- [ ] **Step 4:** Implement `src/vendor.ts`: one `express.static(path, { index: false })` per entry, mounted at `/vendor/<key>`. Call `mountVendor(app)` where the KaTeX line was.
- [ ] **Step 5:** Run `npx vitest run tests/security.test.ts`. Expected: PASS.
- [ ] **Step 6: Offline browser test** (Review Focus 3), `e2e/study.e2e.ts`, `test("nothing is loaded from outside this computer")`: record `page.on("request")` URLs, load `/`, click each top tab (in Task 5 terms `[data-tab=today|practice|learn|library]`; until Task 5 lands, click `[data-view=chat|notes|study]`), and assert every URL starts with the test server's base URL. Run `npx playwright test -g "outside this computer"`. Expected: PASS.
- [ ] **Step 7:** Commit: `git commit -m "Serve Lucide, AutoAnimate, Split.js, Marked, DOMPurify and fonts from the app"`.

### Task 2: Night study colours, fonts and component classes

**Files:**
- Modify: `public/input.css` (`@theme` and new component classes), `public/theme.js`, `public/index.html` (`<head>` font links)
- Test: `tests/theme.test.ts` (new), `e2e/study.e2e.ts`

**Interfaces:**
- Consumes: font URLs from Task 1.
- Produces (used by every screen task):
  - Theme tokens: `--font-sans` Inter stack, `--font-mono` JetBrains Mono stack; `--color-brand-50…900` = Tailwind's violet scale (`#f5f3ff #ede9fe #ddd6fe #c4b5fd #a78bfa #8b5cf6 #7c3aed #6d28d9 #5b21b6 #4c1d95`); `--color-ink-950 #05070f`, `-900 #080b16`, `-800 #0f1424`, `-700 #161d33`, `-600 #222b45`; `--color-paper` unchanged; new `--color-ok #34d399`, `--color-warn #fbbf24`, `--color-bad #fb7185`, `--color-cyan #22d3ee`.
  - Component classes (each with a light and a `.dark` look): `sd-kicker` (mono 11px uppercase muted), `sd-badge` + `sd-badge-ok` / `sd-badge-warn` / `sd-badge-acc`, `sd-card` (rounded-2xl surface + hairline), `sd-hero` (gradient card with gradient hairline border, from prototype v3 `.hero`), `sd-btn` (violet gradient primary) and `sd-btn-ghost`, `sd-row` (list row with bottom hairline and hover), `sd-seg` (segmented control container; children `[aria-current=page]` look selected), `sd-figure` (graph card) with `figcaption` style, `reveal` / `reveal.in` (fade-up once), `#readbar` (2px gradient bar).
  - Dark page background: `#080b16` with the two radial glows from prototype v3 (`.dark body`).

- [ ] **Step 1: Write the failing test** `tests/theme.test.ts` (Review Focus 4). It reads `public/input.css`, pulls the brand and ink token values with a regex, and checks WCAG contrast with a small `contrast(hexA, hexB)` helper defined in the test:
  - `contrast(brand-600, "#ffffff") >= 4.5` and `contrast(brand-700, "#ffffff") >= 4.5` (light-mode accent text)
  - `contrast(brand-300, ink-900) >= 4.5` and `contrast("#7c87a0", ink-900) >= 4.5` (dark-mode accent and muted text)
  - `--font-sans` starts with `"Inter`; `--font-mono` starts with `"JetBrains Mono"`.
- [ ] **Step 2:** Run `npx vitest run tests/theme.test.ts`. Expected: FAIL (old blue brand, old fonts).
- [ ] **Step 3:** Edit `public/input.css` with the tokens and classes above (values from the spec's Visual system and prototype v3). If `#7c87a0` fails on `ink-900`, lighten the muted text token until it passes and use that token for muted text.
- [ ] **Step 4:** `public/theme.js`: add `dark` when the saved theme is `"dark"` **or there is no saved theme** (drop the system-preference fallback). `public/index.html` `<head>`: link `/vendor/fonts/inter/index.css` and `/vendor/fonts/jetbrains-mono/500.css` before `/app.css`.
- [ ] **Step 5:** `npm run css`, then `npx vitest run tests/theme.test.ts`. Expected: PASS.
- [ ] **Step 6: Browser test** `test("night study is the default look")`: fresh context, load `/`; `html` has class `dark`; `getComputedStyle(document.body).backgroundColor` is `rgb(8, 11, 22)`; `getComputedStyle(document.body).fontFamily` contains `Inter`. Run it. Expected: PASS. Run the full browser suite: all pass.
- [ ] **Step 7:** Commit: `"Night study theme: violet and night tokens, Inter and JetBrains Mono, sd-* component classes"`.

### Task 3: Lucide icons, and no emoji anywhere

**Files:**
- Modify: `public/js/icons.js`, `public/index.html` (load `/vendor/lucide/lucide.min.js` as a classic `<script>` in `<head>` after `theme.js`), and every file with emoji: `granola.js`, `quiz.js`, `cards.js`, `exams.js`, `shell.js` (plus any the test finds)
- Test: `tests/no-emoji.test.ts` (new), `e2e/study.e2e.ts`

**Interfaces:**
- Consumes: `/vendor/lucide/lucide.min.js` (Task 1), which defines `window.lucide.icons` (PascalCase name → icon node data; confirm the shape with `node -e` on the installed file before writing the converter).
- Produces: `icon(name: string, cls?: string): string` and `ICON_NAMES: string[]`, same signatures as today. Existing names map to Lucide icons: `today→Sun, cards→Layers, quiz→ListChecks, problems→Calculator, tutor→GraduationCap, exam→FileCheck2, progress→ChartNoAxesColumn (or BarChart3), chat→MessageCircle, notes→FileText, study→BookOpen, game→Gamepad2, save→Save, trash→Trash2, download→Download, doctor→Activity, theme→Moon, search→Search, sparkles→LayoutGrid (the "all classes" mark; no sparkle), inbox→Inbox, trend→TrendingUp, finance→Landmark, ledger→BookOpenCheck, book→Book, hourglass→Hourglass, pen→PenLine, check→Check, warn→TriangleAlert, skip→SkipForward, redo→RotateCcw, pause→Pause`. New names: `target→Target, learn→GraduationCap, library→Library, practice→Target, chevron→ChevronDown, plus→Plus, upload→UploadCloud, x→X, menu→EllipsisVertical, quote→Quote`. If a Lucide name doesn't exist in the installed version, pick the closest one that does.

- [ ] **Step 1: Write the failing test** `tests/no-emoji.test.ts`: read `public/index.html` and every `public/js/*.js`; assert no character matches `/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}\u{2705}\u{274C}]/u`, reporting file and line for each hit.
- [ ] **Step 2:** Run it. Expected: FAIL listing 🔥 🎉 ✨ 😕 🤷 🎯 📄 📚 ✓ ✗ and others.
- [ ] **Step 3:** Rewrite `icons.js` to build each SVG string from `window.lucide.icons[...]` (stroke `currentColor`, `stroke-width` 1.8, `aria-hidden="true"`, the given `cls`). Replace every emoji with an `icon(...)` call or plain words (🔥 streak → `icon("trend")`; 🎉 → no icon; ✓/✗ → `icon("check")` / `icon("x")`).
- [ ] **Step 4:** Run `npx vitest run tests/no-emoji.test.ts`. Expected: PASS.
- [ ] **Step 5: Browser test** `test("every icon draws")`: on `/`, evaluate `import("/js/icons.js")` and, for each name in `ICON_NAMES`, render `icon(name)` into a div and assert it contains an `<svg>` with at least one child shape. Run the full browser suite: all pass.
- [ ] **Step 6:** Commit: `"Lucide icons everywhere, no emoji in the interface"`.

### Task 4: The navigation model (pure)

**Files:**
- Create: `public/js/nav.js` (no imports, no DOM; loadable by Vitest)
- Test: `tests/nav.test.ts`

**Interfaces:**
- Produces:
  - `TABS`: `[{ id, label, icon, subs: [{ id, label }] }]`, exactly:
    - `today` "Today" (`today`): `today` "Today", `progress` "Progress"
    - `practice` "Practice" (`practice`): `quiz` "Quiz", `problems` "Problems", `flashcards` "Flashcards", `tests` "Practice tests", `mistakes` "Mistakes"
    - `learn` "Learn" (`learn`): `ask` "Ask", `tutor` "Tutor"
    - `library` "Library" (`library`): `notes` "Notes", `inbox` "Inbox"
  - `viewFor(tab, sub) → { view: "chat"|"notes"|"study", studySub?: string, course?: "unsorted" }`: today/today→study `today`; today/progress→study `progress`; practice/quiz→study `quiz`; practice/problems→study `problems`; practice/flashcards→study `cards`; practice/tests→study `exam`; practice/mistakes→study `mistakes`; learn/ask→`chat`; learn/tutor→study `tutor`; library/notes→`notes`; library/inbox→`notes` + `course: "unsorted"`.
  - `placeOf(view, studySub) → { tab, sub }`: the inverse (chat→learn/ask, notes→library/notes, study `cards`→practice/flashcards, etc.).
  - `parseHash(hash: string) → { tab, sub }`: `"#/practice/quiz"` → practice/quiz; a known tab with no or unknown sub → that tab's first sub; anything else (including the pre-redesign `"#/quiz"`, `"#/nope/x"`, `""`) → today/today. Exception: a bare old sub name that is a practice sub (`#/quiz`, `#/problems`) maps to practice/that sub.
  - `hashFor({ tab, sub }) → string`: `"#/" + tab + "/" + sub`.
  - `jumpTargets(query: string, courses: {id, name}[]) → { kind: "screen"|"class", tab?, sub?, course?, label, hint }[]`: every sub as a screen ("Practice tests", hint "Practice"), every class plus "All classes" (`course: "all"`); empty query → all screens; otherwise case-insensitive, label-prefix matches first, then word-prefix, then substring; at most 8.

- [ ] **Step 1: Write the failing tests** `tests/nav.test.ts` (Review Focus 2): one `it` per bullet above, with the exact inputs and outputs listed, plus `placeOf(viewFor(t, s))` returns `{t, s}` for every tab/sub except library/inbox (→ library/notes), and `parseHash(hashFor(x))` equals `x` for every tab/sub.
- [ ] **Step 2:** Run `npx vitest run tests/nav.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `public/js/nav.js` with the signatures above.
- [ ] **Step 4:** Run the test. Expected: PASS.
- [ ] **Step 5:** Commit: `"Navigation model: four tabs, their sub-screens, hash links and jump targets"`.

### Task 5: The new header, tabs, sub-nav and links

**Files:**
- Modify: `public/index.html` (remove the desktop `<aside>` sidebar and the old `role=tablist`; add the new header), `public/js/shell.js` (`renderHeader`, `setView`, new `goTo`), `public/js/quiz.js` (`subSwitch` no longer renders inside `#studyBody`), `public/js/cards.js` (`renderStudy` dispatches `mistakes`), `public/js/mistakes.js` (new `renderMistakesHome`), `public/js/events.js`, `public/js/today.js` (no `subSwitch` call)
- Test: `e2e/study.e2e.ts`

**Interfaces:**
- Consumes: `TABS`, `viewFor`, `placeOf`, `parseHash`, `hashFor` (Task 4); `icon` (Task 3); `sd-*` classes (Task 2); `mistakesBannerHtml(m, kind)` and `startMistakes(kind)` from `mistakes.js`.
- Produces:
  - DOM: header `<header id="topbar">` containing brand, `<nav role="tablist">` with `<button role="tab" data-tab="today|practice|learn|library">`, `#jumpBtn` (search pill, opens the palette), `#scopeBtn` (class switcher: dot, full class name hidden below 1000px, mono code, mono countdown), theme toggle; below it `<div id="subnav" class="sd-seg">` with `<button data-sub="…">` for the current tab's subs; `#readbar` inside the header.
  - `goTo(tab: string, sub?: string): Promise<void>` in `shell.js`: sets `state.tab`/`state.tabSub`, applies `viewFor` (calls existing `setView`, sets `state.study.sub`, selects the Inbox course for library/inbox), writes `location.hash = hashFor(...)` without adding a duplicate history entry, re-renders header and sub-nav. `setView` stays and is only called by `goTo`.
  - `renderMistakesHome()` in `mistakes.js`: kicker "ECON 301 · Mistakes" style heading, the two existing banners (questions, problems) from `mistakesBannerHtml`, or an empty state "No mistakes due" with the cleared count.
  - On load and on `hashchange`: `goTo(...parseHash(location.hash))`. The last tab is remembered through the hash, replacing `localStorage.view`.
  - The sidebar's pieces move: course list → class switcher menu (Task 6); streak → Today (Task 7); Granola card, AI status chip, demo toggle, Doctor and Manage classes → class switcher menu (Task 6). Keep their element ids so existing listeners keep working.

- [ ] **Step 1: Update the browser-test helpers first** (they are the failing tests): `openStudy(page, sub)` becomes `goTo(page, tab, sub)` that clicks `[data-tab=tab]` then `#subnav [data-sub=sub]`. Old → new: `[data-view="study"]` → `[data-tab="today"]`; `[data-view="notes"]` → `[data-tab="library"]`; `[data-view="chat"]` → `[data-tab="learn"]`; sub `cards` → practice/`flashcards`; `quiz`, `problems` → practice; `exam` → practice/`tests`; `tutor` → learn; `progress` → today/`progress`. Keep every other locator (`#studyBody`, `#startQuiz`, `#revealBtn`…).
- [ ] **Step 2: Add the new browser tests:**
  - `"four tabs, each with its own sub-screens"`: clicking each `[data-tab]` sets `aria-selected=true` on it only and shows that tab's `#subnav` buttons (labels from `TABS`).
  - `"a reload keeps your place"`: go to practice/problems, reload, `#subnav [data-sub=problems]` has `aria-current=page` and `location.hash` is `#/practice/problems`.
  - `"old and broken links open Today"` (Review Focus 2): load `/#/nope/x` → Today is selected; load `/#/quiz` → practice/quiz; no console errors (`watch(page)` empty).
  - `"leaving a quiz mid-way and coming back keeps your place"` (Review Focus 1): start a quiz, answer question 1, click Library, click Practice → the quiz is still on question 2 (the "Question 2" text is visible).
  - `"no sideways scrolling on a phone"` (Review Focus 5): at 375×812, on each tab, `document.documentElement.scrollWidth <= innerWidth`.
- [ ] **Step 3:** Run `npx playwright test`. Expected: the new and updated tests FAIL (no `[data-tab]`).
- [ ] **Step 4:** Implement the header, sub-nav, `goTo`, hash handling, `renderMistakesHome`, and the `renderStudy` dispatch for `mistakes`. The busy-run rule already in `setView` (`studyMoreBusy`, quiz `play`) must still decide whether a run is kept.
- [ ] **Step 5:** `npm run css && npx playwright test`. Expected: all PASS. Then `npx vitest run`: all PASS.
- [ ] **Step 6:** Commit: `"Four tabs on top with sub-screens, hash links that survive reloads, mistakes screen"`.

### Task 6: Class switcher menu and the ⌘K jump palette

**Files:**
- Modify: `public/js/panels.js` (picker → jump palette; new class menu), `public/js/events.js` (⌘K/Ctrl+K, arrow keys, Enter, Esc), `public/index.html` (`#picker` markup and a `#classMenu` popover)
- Test: `e2e/study.e2e.ts`

**Interfaces:**
- Consumes: `jumpTargets` (Task 4), `goTo` (Task 5), existing `selectCourse(id)`, `openSource(id)`, `GET /api/notes/search?q=…` (returns ranked notes with ids and titles), upcoming exams from `GET /api/study/exams?course=all` (each has `course` and `daysLeft`; the nearest per class gives that class's countdown; a class with no upcoming exam shows none). Fetch it with `refreshState()` and keep it in `state.exams`.
- Produces: `#scopeBtn` opens `#classMenu`: "All classes", each visible class (name, code, mono countdown), Inbox, then a divider and the moved sidebar items (Manage classes, Doctor, Granola sync status, AI status, Demo mode, Backups). ⌘K opens `#picker` as a palette: results from `jumpTargets(query, courses)` plus, for queries of 2+ characters, up to 5 notes from `/api/notes/search` (kind `note`, opens the note via `goTo("library","notes")` then `openSource`).

- [ ] **Step 1: Write the failing browser tests:**
  - `"the class switcher changes what you see"`: open `#scopeBtn`, pick the seeded ECON301 class, the switcher shows `ECON301`, and Library lists only that class's notes.
  - `"⌘K jumps to a screen and to a note"`: press `Meta+K` (and `Control+K` in a second test), type `tests`, Enter → practice/tests selected; open again, type part of a seeded note title, Enter → the source panel shows that title.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement the menu and palette (keep `#picker`, `#pickerInput`, `#pickerList` ids; rows keep `data-pick` with a value that `pick()` can route: `screen:tab/sub`, `class:ID`, `note:ID`).
- [ ] **Step 4:** Run the full browser suite. Expected: PASS.
- [ ] **Step 5:** Commit: `"Class switcher menu with countdowns, and a ⌘K palette that jumps to screens, classes and notes"`.

### Task 7: Scrolling and motion helpers

**Files:**
- Create: `public/js/motion.js`
- Modify: `public/js/main.js` (start it), `public/js/notes.js` / `public/js/chat.js` / `public/js/mistakes.js` lists get `data-animate`
- Test: `e2e/study.e2e.ts`

**Interfaces:**
- Consumes: `/vendor/auto-animate/index.mjs` (Task 1), `#readbar` (Task 5), `reveal` class (Task 2).
- Produces: `init()` in `motion.js` that (a) moves `#readbar` width with the scroll position of whichever of `#messages`, `#notesGrid`, `#studyView` is visible, (b) adds `in` to `.reveal` elements the first time they enter the viewport (IntersectionObserver, re-scanned with a MutationObserver like `math.js` does), (c) calls `autoAnimate(el)` once on every element with `data-animate`. Under `prefers-reduced-motion: reduce` it adds `in` to every `.reveal` immediately and skips AutoAnimate.

- [ ] **Step 1: Write the failing browser tests:**
  - `"reading bar follows the scroll"`: on Library with the seeded notes, scroll `#notesGrid` to the bottom; `#readbar` width > 90% of the header width.
  - `"reduced motion shows everything at once"`: the suite already runs with `reducedMotion: "reduce"`; on Today, every `.reveal` has class `in` right after load.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement `motion.js` and add it to the `init` list in `main.js` (last).
- [ ] **Step 4:** Run the full browser suite. Expected: PASS.
- [ ] **Step 5:** Commit: `"Reading bar, fade-in on scroll and list animation, all off under reduced motion"`.

### Task 8: Today in the v3 look

**Files:**
- Modify: `public/js/today.js` (`renderToday`), `public/js/progress.js` (restyle only)
- Test: `e2e/study.e2e.ts`

**Interfaces:**
- Consumes: `sd-*` classes, `reveal`, `icon`, existing `TD` state and plan data, existing mastery data from `/api/study/...` already loaded for Progress.
- Produces: Today layout from the spec: `sd-kicker` with the date (`Monday, 1 December` style, from `new Date()`), `<h1>` "Today", a one-line summary (next exam countdown if any + planned minutes), the current step as the one `sd-hero` card (existing Start/resume buttons and `data-today-*` attributes unchanged), the plan as numbered `sd-row`s under an `<h2>` "Today's plan" (the browser tests look for that heading), and a right column: exam readiness (a ring with a percentage only when the app computes one; otherwise countdown only), weakest topics, mistakes due, streak in mono ("STREAK 3 DAYS").

- [ ] **Step 1: Write the failing browser test** `"Today shows the date, the plan and no made-up numbers"`: `.sd-kicker` text matches the weekday of the test's date; heading "Today's plan" visible; with the seeded data that has no exam readiness number, no element with text matching `/\d+%/` inside the readiness column.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Restyle `renderToday` and `renderProgress` (Progress only gets the new classes; its content is unchanged).
- [ ] **Step 4:** Run the full browser suite. Expected: PASS.
- [ ] **Step 5:** Commit: `"Today in the new look: date, Up next card, numbered plan, honest readiness"`.

### Task 9: Practice screens in the v3 look

**Files:**
- Modify (restyle only, behaviour unchanged): `public/js/quiz.js`, `public/js/problems.js`, `public/js/cards.js`, `public/js/exams.js`, `public/js/realexam.js`, `public/js/mistakes.js`, `public/js/graph.js` (colours and mono tick labels only), `public/js/walkthrough.js`
- Test: `e2e/study.e2e.ts`

**Interfaces:**
- Consumes: `sd-*` classes, `icon`, `reveal`.
- Produces: screens matching prototype v3's Practice tab: `sd-kicker` with class code and name, answer options as rounded rows with a mono letter key (`data-opt` kept), a right answer marked by the `sd-badge-ok` label "CORRECT", thin segmented progress, every graph inside `figure.sd-figure` with a `figcaption` "Figure N. …" (N counts figures on the screen from 1), graph curves keep the colours `graph.js` assigns but drawn from the new palette with a soft glow, tick labels in JetBrains Mono. Cheat sheets stay inside Practice tests next to each exam (moving them is out of scope for the 2-day budget).

- [ ] **Step 1: Write the failing browser test** `"graphs are captioned figures"`: open a seeded quiz question with a graph; `figure.sd-figure figcaption` text starts with `Figure 1.`.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Restyle each file. Keep every id and `data-*` attribute the browser tests use (`#startQuiz`, `#checkAnswer`, `#nextQ`, `#startPractice`, `#problemInput`, `#stepInput`, `#giveUp`, `#nextP`, `#examHandIn`, `#dragDot`, `#revealBtn`, `[data-grade]`, `[data-opt]`, `[data-walk]`, `[data-wt-next]`, `[data-del-card]`).
- [ ] **Step 4:** Run the full browser suite and `npx vitest run`. Expected: PASS.
- [ ] **Step 5:** Commit: `"Practice screens in the new look, graphs as captioned figures"`.

### Task 10: Learn (Ask and Tutor) and Library in the v3 look

**Files:**
- Modify: `public/js/chat.js` (`renderMarkdown`, `renderAnswer`, `messageEl`), `public/js/notes.js` (notes list, source panel), `public/js/tutor.js`, `public/js/inbox.js`, `public/js/trash.js`, `public/js/restore.js` (restyle), `public/index.html` (`#source` panel)
- Test: `e2e/study.e2e.ts`, existing hostile-text tests

**Interfaces:**
- Consumes: `/vendor/marked/marked.esm.js`, `/vendor/dompurify/purify.es.mjs`, `/vendor/split/split.es.js` (Task 1); `sd-*` classes; `data-animate` (Task 7).
- Produces:
  - `renderMarkdown(src: string): string` now = `DOMPurify.sanitize(marked.parse(src))`, with the same output classes (`.md`) the CSS styles. Citations still go through `CITE_RE` in `renderAnswer`, but show as numbered superscript markers (¹ ²) with a numbered "Sources" list under the answer; each marker and list item opens the note exactly as the old chip did (keep the old chip's `data-*` attributes on the new elements).
  - Ask answers: no chat bubble for the tutor side; the question as a muted line, the answer as a document block.
  - At 1024px and wider, opening a source in Learn shows it in a right-hand pane resizable with Split.js (gutter styled as the prototype); narrower keeps today's full-screen sheet.
  - Source panel: a note with 3 or more `##` headings gets a contents list at the top of the panel that highlights the heading being read and scrolls smoothly to a clicked one (the spec's contents rail; lesson pages get theirs in project 2).
  - Library: notes as `sd-row`s (icon, title, class, mono date) in a list with `data-animate`; filter box + class chips; "Add PDF or photo" as a drop zone (`#pdfInput` kept); buttons for Trash and Backups (`[data-trash-open]`, `[data-restore-open]` kept).
- [ ] **Step 1: Write the failing browser tests:**
  - `"answers cite sources as footnotes"`: ask a seeded question; the answer contains `sup` markers and a "Sources" list whose first item opens the source panel.
  - `"Library lists notes as rows and filters them"`: type part of a seeded title in `#notesSearch`; only matching rows remain.
  - `"long notes get a contents list"`: open a seeded note with 3+ `##` headings; the panel shows a contents list with one entry per heading; clicking the last one scrolls it into view.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement. The existing hostile-text tests (`expectNothingRan`) must still pass unchanged: they prove DOMPurify is wired correctly.
- [ ] **Step 4:** Run the full browser suite and `npx vitest run`. Expected: PASS.
- [ ] **Step 5:** Commit: `"Learn and Library in the new look: footnoted answers, Marked + DOMPurify, Split.js source pane, animated note list"`.

### Task 11: Check everything, then go live

**Files:** none new (fixes only, each in its own commit)

- [ ] **Step 1:** `npm run css && npx tsc --noEmit && npx vitest run && npx playwright test` (run with `caffeinate -i`). Expected: all PASS.
- [ ] **Step 2: Visual check** with the dev launch config (scratch copy of data, never the live `data/`): screenshots of Today, Practice (quiz with a graph), Learn (an answer with sources), Library at 375, 768, 1024 and 1440px, in dark and light. Fix anything that overflows, overlaps or reads poorly; compare against prototype v3. Send the owner the 1440px dark screenshots.
- [ ] **Step 3: Go live** with the usual routine: live app idle (no `claude -p`, no unfinished sittings, no answers in the last 10 minutes); `VACUUM INTO data/backups/studydeck-YYYYMMDD-HHMMSS.db`; `git tag before-redesign` in `studydeck`; `git merge --ff-only improve`; `npm install`; restart `npm start` in its terminal tab; smoke test (`/` loads, each tab renders, `/api/state` OK).
- [ ] **Step 4:** Commit any fixes; update the memory note; ask the owner before pushing.
