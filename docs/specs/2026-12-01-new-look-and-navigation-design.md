# StudyDeck: new look and navigation (project 4 of 4)

Date: 2026-12-01 · Status: approved by the owner 2026-12-01.

## Why

StudyDeck works, but it does not look or feel like a product someone would pay for, and getting around it is confusing:
three top tabs (Chat, Notes, Study) with seven more sub-tabs under Study. The owner uses it to study for any class,
alone for now (selling it "maybe one day" is not a goal for this work, but nothing here should make it impossible).
Finals are about 10 days away, so this project is capped at about two days of work; it is the frame the other three
projects (trusted graphs, practice-test builder, teaching tutor) land in, which is why it goes first.

## Goals

1. **Four tabs on top**: Today, Practice, Learn, Library, with a class switcher on the right (all classes, or one class,
   each with its exam countdown; remembers the last pick) and ⌘K to jump anywhere.
2. **The "v3" look** across every screen (see Visual system).
3. **Official, not AI-looking writing and format**: no sparkle icons, no chatty greetings, full class names, numbered
   lists, figure captions, footnoted sources, small monospace labels.
4. **Better scrolling**: a reading-progress bar under the header, gentle fade-in of sections, sticky figures, and a
   contents rail on long pages.
5. **Use the approved libraries**: Lucide (icons), AutoAnimate (list motion), Split.js (side-by-side panes on Learn),
   Marked + DOMPurify (rendering text), Inter + JetBrains Mono (fonts), all served from the app itself so it works offline.
6. Nothing a test checks today breaks: all unit tests and all 43 browser tests still pass (updated where a test names
   a tab that moved, never weakened).

## Non-goals (this project)

- New study features. The teaching tutor (project 2), graph library and drills (project 1), practice-test builder
  (project 3) and the endless-examples panel are separate projects. This project only leaves them a place: the Learn
  tab's lesson-page layout and the Practice tab's "Graph drills" slot (hidden until project 1 ships).
- Rewriting the front end in a framework (React etc.).
- Accounts, sign-up, onboarding, hosting.
- Windows support (Mac only for now).

## Anti-goals (would make this a failure even if it "works")

- It looks AI-made: purple-everything, sparkles, chat bubbles for lessons, emoji, gimmicky motion.
- Something that worked before stops working, or the owner's data is touched.
- It needs the internet: fonts or scripts loaded from a CDN.
- It is slower or harder to get to the common things (today's plan, a quiz, a note) than it is now.

## Constraints (from the project's standing rules)

- No paid services, no API keys; all AI still goes through `claude -p` (this project adds no AI calls).
- Private data never leaves the machine and is never committed (`notes/`, `data/`, `.env`). The GitHub repo is public.
- Tests for all new code; explain before fixing; commit locally; ask before any push.
- The live app runs from `studydeck/`; work happens in the `studydeck-work` worktree (branch `improve`) and goes live
  by fast-forward after a backup, as for every earlier phase. No database or schema change is expected.
- Must respect `prefers-reduced-motion`, keep visible focus rings, 44px touch targets and 4.5:1 text contrast
  (ui-ux-pro-max accessibility rules, which the app already follows).

## Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | **Restyle in place**: keep the plain-JS modules in `public/js`; new shell and tabs; remap the colour tokens; restyle each screen | Fits two days; the 43 browser tests keep guarding behaviour; some screens keep their current structure under the new skin | **Chosen** (builder's call, stated to the owner) |
| B | Rebuild the front end in React + a component kit | Most "app-like" components, but ~2 weeks and every browser test rewritten, inside the exam window | Rejected |
| C | Restyle only the top bar and tabs | One day, but the screens inside still look old: fails the "pay for it" bar | Rejected |

## Decisions the owner made

- **Layout B**: activity tabs on top + class switcher on the right (over a class sidebar, which was recommended).
- **Style "Night study"**: dark by default, violet accent, glowing graphs; a light mode still exists.
- **Prototype v3** is the reference: v1's look (gradient "Up next" card, rounded cards, Inter, glow, frosted top bar)
  with v2's writing, lesson layout and scrolling. v2's serif headings and flat look were rejected.
- Endless examples per concept are wanted (built in project 2; the lesson page reserves section 4 for them).

Reference files (scratchpad, not in the repo): `prototype-v3.html` (the look), `tabs.html` (where things go).

## Information architecture

```
StudyDeck   Today   Practice   Learn   Library        [● Intermediate Microeconomics  ECON 301 │ 10 DAYS ▾]  [⌘K]

TODAY     Today's plan (one Start), "Up next" card, exam readiness, weakest topics, mistakes due.
          Progress (today's own sub-tab) moves here as a section/subpage.
PRACTICE  Sub-nav: Quiz · Problems · Flashcards (was "Cards") · Practice tests (was "Exam") · Mistakes
          (+ Graph drills, hidden until project 1)
LEARN     Ask (today's Chat) · Tutor · graph walkthroughs ("Walk me through it") · Cheat sheets
LIBRARY   Notes (today's Notes view, with search) · Inbox · Add PDF or photo · Trash · Backups (Restore)
```

- The class switcher replaces today's course picker (`#picker`, "Everything" scope) and keeps its behaviour:
  "All classes" = today's "Everything". Countdown shows the nearest exam for that class if one is set, nothing if not.
- Dialogs that exist today (Manage classes, Doctor, Trash, Restore, Granola) keep working; they open from the class
  switcher menu or Library as fits.
- ⌘K (and Ctrl+K) opens a jump palette: tabs, sub-screens, classes, and note titles (via the existing
  `/api/notes/search`). Enter goes there. Esc closes.
- The URL hash reflects the tab and sub-screen (e.g. `#/practice/quiz`) so reload and Back keep your place.

## Visual system

Taken from `prototype-v3.html`; the builder turns these into Tailwind 4 `@theme` tokens in `public/input.css`.

- **Colour (dark, default)**: background `#080b16` with two soft radial glows (violet top-left, cyan top-right);
  surfaces `rgba(255,255,255,.035/.06)`; lines `rgba(148,163,184,.12/.2)`; text `#e6e9f2 / #b4bccd / #7c87a0`;
  accent violet `#8b5cf6 / #a78bfa / #c4b5fd`, secondary cyan `#22d3ee`; green `#34d399` = correct/verified,
  amber `#fbbf24` = warning/weak/countdown, rose `#fb7185` = wrong.
- **Colour (light)**: same roles, light surfaces; builder's call, must meet contrast.
- **Type**: Inter (UI and body; tabular numbers), JetBrains Mono for small uppercase labels, times, counts, badges
  and graph tick labels. No serif.
- **Shape**: cards 16–20px radius, controls 10–12px, badges 6px. One gradient-bordered "hero" card per screen at most.
- **Motion**: tab underline with a soft glow; 150–300ms transitions; sections fade/slide in once on scroll;
  AutoAnimate on lists that change (notes filter, inbox, examples, mistakes); all off under reduced motion.
- **Writing rules**: no greetings, no sparkles/emoji, sentence case, numbered lists (01, 02…), "Figure N." captions
  on graphs, sources as footnote markers (¹ ²) with a numbered list underneath, plain status labels in mono caps
  (VERIFIED, TUTOR'S EXAMPLE, PROFESSOR'S FORMAT, WEAK, DONE, 12 MIN).
- **Icons**: Lucide replaces `public/js/icons.js` drawings (same names mapped to Lucide icons), inline SVG,
  `aria-hidden`, every icon-only button keeps an `aria-label`.
- **Graphs**: keep the app's own engine (`public/js/graph.js`); restyle only: glow on curves, mono tick labels,
  violet demand-side / green cost-side defaults are NOT imposed (curve colours stay as the engine assigns them,
  re-tinted to the new palette).
- **Scrolling**: reading bar (2px gradient) under the header on long pages; sticky figures beside long text;
  a contents rail on pages with 3+ sections (lesson pages, long notes); smooth anchor scrolling.

## Screen-by-screen

- **Today**: page kicker with the date; "Today" title; one-line summary ("Finals in 10 days · about 45 minutes");
  gradient "Up next" card = the plan's current step with Begin/Later; the plan as numbered rows with check circles
  and mono time; right column: exam-readiness rings (from existing mastery data; if there is no number to show,
  show the countdown alone, never a made-up %), weakest topics, mistakes due. Progress becomes a section/link here.
- **Practice**: kicker with class code and name; segmented sub-nav; existing quiz, problem, flashcard, exam and
  mistake flows restyled to the v3 look (options as rounded rows with mono A/B/C keys, CORRECT label, thin progress
  segments, graphs in a figure card with caption and readout). Behaviour unchanged.
- **Learn**: Ask (today's chat) restyled; answers rendered with Marked + DOMPurify; citations become footnote
  markers that open the note in a right-hand pane (Split.js, resizable; stacked on narrow windows). Tutor and
  walkthroughs restyled; the lesson-page layout (numbered sections, contents rail, sticky figure) is built as a
  reusable layout here and filled with real teaching content by project 2.
- **Library**: filter box + class chips; notes as rows (icon, title, class, mono date) with AutoAnimate; Inbox and
  "Add PDF or photo" (drop zone, watched folder note) here; Trash and Backups reachable from here.
- **Header**: brand mark, four tabs with Lucide icons and glowing underline, search/⌘K pill, class switcher,
  theme toggle. On narrow windows: icons hide first, then the class name collapses to the code.

## Testing

- Unit tests for new pure logic (e.g. hash-route parsing, the ⌘K result list, the token remap if done in JS).
- Browser tests: every existing test still passes. Tests that navigate by the old tabs are updated to the new tabs
  in the same commit. New browser tests: switching each of the four tabs; class switcher changes scope; ⌘K jumps to
  a note; reload keeps the tab; reduced motion shows content without animation.
- Visual check at 375, 768, 1024 and 1440px in dark and light, with screenshots for the owner.

## Rollout

Same as every earlier phase: build and test in `studydeck-work`; when green, check the live app is idle, back up,
tag `before-redesign`, fast-forward `main`, `npm install`, restart, smoke-test; commit locally; ask before pushing.
Fonts and libraries are added as npm dependencies and served like `/vendor/katex`.

## Calls made while writing this (owner to check)

- Theme: dark is the default for new installs; a light/dark choice already saved in the browser is kept.
- "All classes" stays available on every tab (Practice with "All classes" mixes classes, as today).
- Ask (today's Chat) moves under Learn and becomes Learn's default sub-screen, so it stays one click away.
- Progress becomes a section at the bottom of Today plus a "Progress" link there; it is no longer a tab.
- Cheat sheets live under Learn; Manage classes, Doctor and Granola sync move into the class-switcher menu.
- Exam-readiness rings only show a percentage the app already computes; otherwise just the countdown.
- Graph drills and the endless-examples panel are not shown until their projects ship (no fake placeholders).

## Left to the builder

- How to remap colours: overriding Tailwind theme variables globally vs replacing classes screen by screen
  (the code has ~370 `dark:` classes and heavy use of `slate-*`, `white`, `brand-*`), or a mix.
- Exact light-mode values, spacing scale, and which current sub-screens keep their inner structure.
- Where Manage classes / Doctor / Granola live in the new menus.
- Order of work inside the two days, as long as the app is never left half-converted when it goes live.
