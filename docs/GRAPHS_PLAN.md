# Macro Final Graph Library and Drill: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (Sean chose Native execution earlier) to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A library of the Macro final's graphs, drawn from code templates with exact maths, plus a three-step drill (label, shift, explain) reached from Learn › Graphs and from Today's plan.

**Architecture:** Each graph is a TypeScript template that turns parameters into the existing `GraphSpec` (src/study/graphs.ts), so the existing engine draws it, finds equilibria and judges drags. A drill is stateless: the server picks parameters and a shock, the browser sends them back with each answer, and the server rebuilds the graph to check it. Attempts and "Looks like class" confirmations live in a new local table (migration 15).

**Tech stack:** Node 24, Express 5, `node:sqlite`, TypeScript on the server, plain JS modules in public/js, Vitest, Playwright. No new npm packages.

**Spec (the design Sean approved on 2026-12-10, restated so it travels with the plan):**
- Graphs, in order: dynamic AD-AS (DAD-DAS), Phillips curve, upward-sloping AS with AD, AD-AS (AD, SRAS, LRAS), IS-LM, loanable funds, Solow, labor market. Money supply and the multiplier are formulas, not graphs: out.
- Library page per graph: labelled figure; facts (what each curve is, what shifts it), each linked at run time to a matching passage in Sean's notes found by search, or marked "not found in your notes"; a "pick a shock" control that slides the moved curve; a "Looks like class" confirm (yes / not quite + comment).
- Drill per question: (1) drag axis and curve labels onto a blank graph, checked by code; (2) read a scenario and drag the new equilibrium, judged by the existing `judgeDrag`; (3) write two or three sentences, graded by the existing `gradeWritten` against the template's rubric (a point counts only with evidence quoted from Sean's own answer). Numbers vary per question.
- Lives at Learn › Graphs; Practice is unchanged. Today's plan adds a graph drill for an exam whose class has a graph library.
- DAD-DAS shows "Labels not confirmed yet: add your worksheet" until Sean confirms that page.

## Global Constraints

- No paid services and no API keys; the only AI call is the explain grading, through the existing `deps.runner` (`claude -p`).
- No text from Sean's notes, data or exam formats goes into the repo (it is public). Facts, rubrics and scenarios are written in our own words; note passages are found at run time only.
- Receipts: labels and equilibria are checked by code; an explain point counts only through `gradeWritten`'s verified evidence. If grading fails, nothing is recorded as graded.
- Migration 15 only adds tables. The live go-live routine still applies: idle check, `VACUUM INTO data/backups/…`, tag, `merge --ff-only`, restart.
- Tests for all new code; `npx tsc --noEmit`, `npx vitest run` and `npx playwright test` must pass before each commit that touches them.
- Commit locally in studydeck-work (branch `improve`); never push without asking Sean.
- Plain-language UI copy (Sean's style rules: no em dashes in UI text the app writes, no jargon without a gloss).

## Review Focus

1. **Tampered or stale parameters posted back** (out of range, missing, a shock the template doesn't have): the server answers 400 with a plain message and records nothing. Test in Task 6.
2. **A class with no graph library** (Micro, Clubs) or **All classes** selected: Learn › Graphs shows "No graph library for this class yet" (or lists Macro's when All classes is on), never an error. Test in Task 7.
3. **AI paused or `claude -p` failing during explain:** label and shift still work and are recorded; explain shows the error and records no grade. Test in Task 6.
4. **Touch and keyboard:** labels can be placed by tap-then-tap (and Enter), not only by dragging, at phone width. Test in Task 8.
5. **No matching note passage** (fresh user, demo mode): facts show "not found in your notes" and the page still renders. Test in Task 6.

---

## File Structure

| File | Responsibility |
|---|---|
| `src/study/graphlib/types.ts` (new) | `GraphTemplate`, `Shock`, `Fact`, `ParamSpec`, `Params` types; `checkTemplate()` used by tests |
| `src/study/graphlib/loanable.ts`, `solow.ts`, `labor.ts`, `islm.ts`, `adas.ts`, `asupply.ts`, `phillips.ts`, `dadas.ts` (new) | One template each |
| `src/study/graphlib/index.ts` (new) | `TEMPLATES`, `templatesFor(course)`, `templateById(id)` |
| `src/study/graphdrill.ts` (new) | Drill instances, label check, shift judge, rubric to `GradeInput`, parameter validation |
| `src/study/graphstore.ts` (new) | Attempts, confirmations, per-graph stats, `nextGraphFor(course)` |
| `src/library/migrations.ts` | Migration 15 |
| `src/server.ts` | `/api/graphs…` routes |
| `src/study/mastery.ts` | Plan kind `"graphs"`, `graphId` on `PlanItem` |
| `public/js/nav.js` | Learn › Graphs |
| `public/js/graphlib.js` (new) | Library list, graph page, drill screens |
| `public/js/studyhub.js`, `public/js/progress.js` | Render/load dispatch; plan step start |
| `tests/graphlib.test.ts`, `tests/graphdrill.test.ts`, `tests/graphs-api.test.ts` (new); `e2e/study.e2e.ts` | Tests |

---

### Task 1: Template types and the loanable funds template

**Files:**
- Create: `src/study/graphlib/types.ts`, `src/study/graphlib/loanable.ts`
- Test: `tests/graphlib.test.ts`

**Interfaces:**
- Consumes: `GraphSpec`, `CurveSpec`, `Move`, `Effect`, `buildFigure`, `crossing`, `curveMove`, `equilibriumShift`, `dragProblem` from `src/study/graphs.ts`.
- Produces:
  ```ts
  export type Params = Record<string, number>;
  export interface ParamSpec { name: string; base: number; min: number; max: number }
  export interface Fact { id: string; text: string; search: string }        // search: words to find a passage in the notes
  export interface Shock {
    id: string; label: string; scenario: string;                             // label "Taxes rise"; scenario: the drill's prompt
    apply(p: Params): Params;                                                // the parameters after the change
    moves: { curve: string; move: Move }[];                                  // which curves move, and how
    effects: { x: Effect; y: Effect };                                       // what happens at the equilibrium
    rubric: string[];                                                        // 3 points: cause, curve and direction, effect
  }
  export interface GraphTemplate {
    id: string; title: string; subject: "macro";
    labelsUnconfirmed: boolean;                                              // true = show "Labels not confirmed yet" until Sean confirms
    params: ParamSpec[];
    facts: Fact[];                                                           // 3 to 6
    spec(p: Params, after?: Params): GraphSpec;                             // curves with "after" when after is given; points[0] is the equilibrium the drill uses
    shocks: Shock[];                                                         // 2 to 3
  }
  export function baseParams(t: GraphTemplate): Params;
  export function shockSpec(t: GraphTemplate, shockId: string, p?: Params): GraphSpec;   // spec(p, shock.apply(p))
  export function checkTemplate(t: GraphTemplate, p?: Params): string[];   // problems found; [] when sound
  ```
  `checkTemplate` runs, for each shock: `buildFigure(shockSpec)` succeeds, `dragProblem(...) === undefined`, every `moves` entry is in `curveMove(...)` for that curve, unmoved curves are unchanged, and `equilibriumShift(...)` equals `effects`.

- [ ] **Step 1: Write the failing tests** in `tests/graphlib.test.ts`:
  - `loanable funds: base equilibrium is r = 5 at S = I = 750` using `crossing` on the base spec (defaults Y=5000, a=250, mpc=0.75, T=1000, G=1000, I0=1000, d=50; S = Y − a − mpc(Y−T) − G, vertical; I: r = (I0 − x)/d).
  - `loanable funds: every shock passes checkTemplate` → `expect(checkTemplate(LOANABLE)).toEqual([])`.
  - `loanable funds: taxes up 200 moves S right to 900 and r falls to 2` (exact: `crossing` after = { x: 900, y: 2 }).
  - Shocks and pinned outcomes: `taxes-rise` (T +200): S right; x up, y down. `spending-rises` (G +200): S left; x down, y up. `investment-demand-rises` (I0 +200): I right; x same, y up.
  - Labels: axes "Saving, Investment (S, I)" and "Real interest rate (r)"; curves "S" and "I(r)"; point "E".
- [ ] **Step 2: Run** `npx vitest run tests/graphlib.test.ts` → FAIL (module not found).
- [ ] **Step 3: Implement** `types.ts` (functions above) and `loanable.ts` exporting `LOANABLE: GraphTemplate`. Axes x 0..1500, y 0..10. Curve expressions are built as strings with the parameter values substituted (the engine evaluates arithmetic in x or y only). Facts in our own words, e.g. "National saving is what's left of output after consumption and government spending" with search "national saving consumption government".
- [ ] **Step 4: Run** the test → PASS. Run `npx tsc --noEmit` → no errors.
- [ ] **Step 5: Commit** `feat(graphs): template types and the loanable funds graph`.

### Task 2: Solow and labor market templates

**Files:** Create `src/study/graphlib/solow.ts`, `src/study/graphlib/labor.ts`; extend `tests/graphlib.test.ts`.

**Interfaces:** Consumes Task 1 types. Produces `SOLOW`, `LABOR: GraphTemplate`.

- [ ] **Step 1: Failing tests:**
  - Solow defaults s=0.3, δ=0.04, n=0.02, f(k)=√k: curves "f(k)" (y = √x), "sf(k)" (y = s√x), "(δ+n)k" (y = (δ+n)x); point "k*" on ["sf(k)", "(δ+n)k"]; axes x "Capital per worker (k)" 0..50, y "Output, investment per worker" 0..8. `k* is 25`: crossing = { x: 25, y: 1.5 } (the origin crossing is ignored by `crossing`, as today).
  - Shocks: `saving-rises` (s 0.3→0.4): sf(k) up; x up, y up. `population-growth-rises` (n 0.02→0.04): (δ+n)k steeper; x down, y down. `depreciation-rises` (δ 0.04→0.06): (δ+n)k steeper; x down, y down.
  - Labor defaults A=4, K=100: LD "LD" y = 0.5·A·√(K/x) (MPL of Y = A K^0.5 L^0.5), LS "LS" y = 0.1x; point "E"; axes x "Labor (L)" 0..80, y "Real wage (W/P)" 0..10. Base crossing x ≈ 34.20, y ≈ 3.420 (round to 4 s.f.).
  - Labor shocks: `technology-rises` (A 4→6): LD up; x up, y up. `capital-rises` (K 100→150): LD up; x up, y up. `labor-supply-rises` (LS becomes y = 0.1(x − 10)): LS right; x up, y down.
  - `checkTemplate` returns [] for both.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS. **Step 5: Commit** `feat(graphs): Solow and labor market graphs`.

### Task 3: IS-LM, AD-AS and upward-sloping AS templates

**Files:** Create `src/study/graphlib/islm.ts`, `adas.ts`, `asupply.ts`; extend tests.

**Interfaces:** Produces `ISLM`, `ADAS`, `ASUPPLY: GraphTemplate`.

- [ ] **Step 1: Failing tests:**
  - IS-LM defaults a=250, mpc=0.75, T=1000, I0=1000, G=1000, d=50, M/P=1000, e=0.5, f=100. IS: r = (a − mpc·T + I0 + G − (1−mpc)Y)/d; LM: r = (eY − M/P)/f. Axes x "Output (Y)" 0..6000, y "Real interest rate (r)" 0..20. Base `E` = { x: 4000, y: 10 }. Shocks: `spending-rises` (G +200): IS right; x up, y up. `taxes-rise` (T +200): IS left; x down, y down. `money-supply-rises` (M/P +200): LM right (down); x up, y down.
  - AD-AS (the class's placeholder model) defaults M=1000, V=5, Ȳ=5000, P0=1: AD "AD" y = MV/x; LRAS "LRAS" x = Ȳ; SRAS "SRAS" y = P0. points[0] "E" on ["AD", "SRAS"] (the short-run equilibrium the drill drags). Axes x "Output (Y)" 0..10000, y "Price level (P)" 0..3. Shocks: `money-rises` (M 1000→1250): AD right; x up, y same. `velocity-falls` (V 5→4): AD left; x down, y same. `supply-shock` (P0 1→1.25): SRAS up; x down, y up. Rubric for the AD shocks includes the long-run point (prices adjust until output is back at Ȳ).
  - Upward AS defaults EP=1, Ȳ=5000, a=5000, M=1000, V=5: AS "AS" y = EP + (x − Ȳ)/a; AD "AD" y = MV/x. Axes as AD-AS. Base E = { x: 5000, y: 1 }. Shocks: `expected-price-rises` (EP 1→1.3): AS up; x down, y up. `demand-rises` (M 1000→1250): AD right; x up, y up.
  - `checkTemplate` returns [] for all three.
- [ ] **Steps 2–5** as in Task 2. Commit `feat(graphs): IS-LM, AD-AS and upward-sloping AS graphs`.

### Task 4: Phillips curve and dynamic AD-AS templates

**Files:** Create `src/study/graphlib/phillips.ts`, `dadas.ts`, `src/study/graphlib/index.ts`; extend tests.

**Interfaces:**
- Produces `PHILLIPS`, `DADAS: GraphTemplate`; and in `dadas.ts`:
  ```ts
  export interface Period { t: number; Y: number; pi: number; r: number }
  export function simulate(p: Params, shock: { eps?: number; v?: number; periods?: number }, n: number): Period[];
  ```
  (`shock.periods` = how many periods the shock lasts, default 1.)
- In `index.ts`: `export const TEMPLATES: GraphTemplate[]` in the spec's order (DADAS, PHILLIPS, ASUPPLY, ADAS, ISLM, LOANABLE, SOLOW, LABOR); `templateById(id): GraphTemplate | undefined`; `templatesFor(course: { name: string }): GraphTemplate[]`, which returns the macro set when the course name matches `/macro/i` and [] otherwise.
- [ ] **Step 1: Failing tests:**
  - Phillips defaults Eπ=2, β=0.5, uₙ=5, v=0: "PC" y = Eπ − β(x − uₙ) + v; "LRPC" x = uₙ; point "E" on ["PC", "LRPC"]; axes x "Unemployment rate (u)" 0..10, y "Inflation (π)" 0..8. Shocks: `expected-inflation-rises` (Eπ 2→4): PC up; x same, y up. `cost-shock` (v 0→1): PC up; x same, y up. `natural-rate-rises` (uₙ 5→6): PC right and LRPC right; x up, y same.
  - DAD-DAS standard textbook parameters Ȳ=100, π*=2, α=1, ρ=2, φ=0.25, θπ=0.5, θY=0.5. DAD: Y = Ȳ − [αθπ/(1+αθY)](π − π*) + [1/(1+αθY)]ε; DAS: π = π₋₁ + φ(Y − Ȳ) + v; r = ρ + θπ(π − π*) + θY(Y − Ȳ). Curves "DAD" and "DAS", point "E". Axes x "Output (Y)" 98..102, y "Inflation (π)" 0..4 (narrower than 96..104 so the demand shock's new point is far enough from the old one to drag to). `simulate` with eps −1 for 1 period: period 0 has π ≈ 1.846 and Y ≈ 99.385 (3 d.p.); period 40 is within 0.01 of (100, 2). Cost shock v = +1 for 1 period: period 0 has π > 2 and Y < 100, and the path has no overshoot (Y ≤ 100 + 1e-9 in every period).
  - DAD-DAS drill shocks: `demand-falls` (ε −1 in the impact period): DAD left; x down, y down. `cost-shock` (v +1): DAS up; x down, y up. `DADAS.labelsUnconfirmed === true`; all others are false.
  - `templatesFor({ name: "Macroeconomics" })` has 8 entries; `templatesFor({ name: "Microeconomics" })` is []. `checkTemplate` returns [] for every template in `TEMPLATES`.
- [ ] **Steps 2–5** as before. Commit `feat(graphs): Phillips curve and dynamic AD-AS graphs`.

### Task 5: Drill logic

**Files:** Create `src/study/graphdrill.ts`; test `tests/graphdrill.test.ts`.

**Interfaces:**
- Consumes `TEMPLATES`, `templateById`, `shockSpec`, `checkTemplate`; `buildFigure`, `judgeDrag`, `DragJudgement` from graphs.ts; `GradeInput` from written.ts.
- Produces:
  ```ts
  export class DrillError extends Error {}
  export interface Slot { id: string; kind: "x-axis" | "y-axis" | "curve"; at: [number, number] }   // where the label goes, in graph units
  export interface DrillQuestion { graphId: string; shockId: string; params: Params; scenario: string; figure: Figure; slots: Slot[]; options: string[] }
  export function newDrill(graphId: string, rand?: () => number, shockId?: string): DrillQuestion;
  export function validParams(t: GraphTemplate, raw: unknown): Params;        // throws DrillError when missing, non-numeric or outside [min, max]
  export function checkLabels(q: { graphId: string; params: Params }, placed: Record<string, string>): { correct: boolean; slots: { id: string; given: string; right: string; ok: boolean }[] };
  export function judgeShift(q: { graphId: string; shockId: string; params: Params }, point: { x: number; y: number }): DragJudgement & { after: Figure };
  export function explainInput(q: { graphId: string; shockId: string }, answer: string): GradeInput;   // n: 1; rubric ids "p1".."p3"
  ```
- Rules: `newDrill` jitters each param by up to ±15% (rounded to 2 significant figures, kept within [min, max]), then keeps the first draw for which `checkTemplate(t, p)` is [] (at most 20 draws, else base params). `figure` is the built Figure with its curve labels blanked afterwards (the spec keeps them, so the engine's checks still run); slots are the two axes plus each curve's `labelAt`. `options` are the right labels plus three labels from other templates, shuffled with `rand`. `checkLabels` compares exactly (trimmed). An unknown graph or shock throws `DrillError`.
- [ ] **Step 1: Failing tests:** a seeded `rand` gives the same question twice; params are within range and pass `checkTemplate`; the figure has no curve labels; `options` include every right label; `checkLabels` passes for right placements and names the wrong slot otherwise; `judgeShift` at the true point is correct and at the start point is matched "stay"; `validParams` throws for `{ T: 1e9 }` and for a missing param; `explainInput` carries the shock's three rubric points; an unknown shock throws `DrillError`.
- [ ] **Steps 2–5.** Commit `feat(graphs): drill logic for labels, shifts and explanations`.

### Task 6: Storage, routes and fact sources

**Files:** Modify `src/library/migrations.ts` (append version 15); create `src/study/graphstore.ts`; modify `src/server.ts`; test `tests/graphs-api.test.ts` (pattern: tests/obsidian-api.test.ts).

**Interfaces:**
- Migration 15, "study: graph drill attempts and confirmations":
  ```sql
  CREATE TABLE graph_attempts (id INTEGER PRIMARY KEY AUTOINCREMENT, course TEXT NOT NULL, graph_id TEXT NOT NULL, shock_id TEXT NOT NULL, step TEXT NOT NULL, correct INTEGER NOT NULL, detail TEXT, at INTEGER NOT NULL);  -- step: label | shift | explain; for explain, correct = earned points, detail = max
  CREATE INDEX idx_graph_attempts ON graph_attempts (course, graph_id, at);
  CREATE TABLE graph_confirms (course TEXT NOT NULL, graph_id TEXT NOT NULL, verdict TEXT NOT NULL, comment TEXT, at INTEGER NOT NULL, PRIMARY KEY (course, graph_id));  -- verdict: yes | no
  ```
- `graphstore.ts`: `recordAttempt(db, a)`, `setConfirm(db, course, graphId, verdict, comment?)`, `graphStats(db, course): Map<graphId, { tries: number; right: number; last?: number; confirmed?: "yes" | "no" }>`, `nextGraphFor(db, course, templates): GraphTemplate | undefined` (never-drilled first in template order, then lowest share right over the last 10 attempts; ties go to the older `last`).
- Routes (all through `studyRoute` and `sdb()`, course from the query or body like the other study routes):
  - `GET /api/graphs?course=` → `{ graphs: { id, title, labelsUnconfirmed, stats }[] }` ([] for a class without a library; for `all`, the union over the active classes that have one, each tagged with its course).
  - `GET /api/graphs/:id?course=` → `{ id, title, labelsUnconfirmed, confirmed, figure, facts: { text, source?: { noteId, title, date, snippet } }[], shocks: { id, label }[] }`; `source` is the top `searchNotes(db, fact.search, { courses: [course], limit: 1 })` hit, if any.
  - `GET /api/graphs/:id/shock/:shockId` → `{ before: Figure, after: Figure, periods?: Period[] }` (periods for DAD-DAS: 12 periods).
  - `POST /api/graphs/:id/confirm` `{ course, verdict, comment? }`.
  - `POST /api/graphs/:id/drill` `{ course, shockId? }` → `DrillQuestion` without the answers.
  - `POST /api/graphs/:id/drill/label` `{ course, shockId, params, placed }`, `…/shift` `{ …, point }`, `…/explain` `{ …, answer }`. Each validates with `validParams` (400 on `DrillError`) and records an attempt. Explain: 409 when AI is paused, the message the other routes use; on runner failure or an unreadable grade, 502 and no attempt recorded; otherwise `recordUsage(db, "quiz", calls, costUsd)` and return the `WrittenGrade`.
- [ ] **Step 1: Failing tests** (fake runner as in obsidian-api.test.ts): the list for ECON300 has 8 graphs and the list for ECON301 is []; a graph page returns a figure and facts, with `source` undefined when no note matches; drill → label with right answers → `{ correct: true }` and one attempt row; shift at the true point is correct; `params: { T: 1e9 }` → 400 and no row; explain with a fake runner returning a valid grade → earned/max recorded; explain with a runner that throws → 502 and no explain row; confirm then list shows `confirmed: "yes"`. Add a migration test: version 15 creates both tables on a v14 database.
- [ ] **Steps 2–5.** Commit `feat(graphs): storage, routes and note links for the graph library`.

### Task 7: Learn › Graphs: library list and graph page

**Files:** Modify `public/js/nav.js` (learn subs add `{ id: "graphs", label: "Graphs" }`; `STUDY_PLACE.graphs = ["learn", "graphs"]`), `public/js/studyhub.js` (render/load dispatch for `S.sub === "graphs"`), `public/index.html` (no new markup unless a container is needed); create `public/js/graphlib.js`; extend `tests/nav.test.ts` and `e2e/study.e2e.ts`.

**Interfaces:**
- Consumes the Task 6 routes and `figureSvg(fig, caption, opts)` from graph.js.
- Produces `export function renderGraphs()`, `export async function loadGraphs()` and a state object `GR = { mode: "list" | "page" | "drill", list, page, drill }` in graphlib.js; routes `#/learn/graphs`.
- List: one row per graph (title, "Labels not confirmed yet" badge when `labelsUnconfirmed` and not confirmed, last result). Page: the figure; facts with "From your notes: <title>, <date>" and the snippet, or "Not found in your notes"; a shock picker that animates before → after (DAD-DAS steps through the periods with Next); "Looks like class" yes / not quite + comment; a "Drill this graph" button.
- [ ] **Step 1: Failing tests:** nav unit test: `viewFor("learn", "graphs")` → `{ view: "study", studySub: "graphs" }` and `placeOf("study", "graphs")` → learn/graphs. e2e: with the seeded Macro class, Learn › Graphs lists "Loanable funds"; opening it shows the figure and a fact; picking "Taxes rise" shows the moved curve S′; with a Micro class selected the screen says "No graph library for this class yet"; no console errors.
- [ ] **Steps 2–5.** Commit `feat(graphs): Learn › Graphs library and graph pages`.

### Task 8: The drill screens

**Files:** Modify `public/js/graphlib.js`, `public/js/studyevents.js` (only if the module's own listeners aren't enough); extend `e2e/study.e2e.ts`.

**Interfaces:** Consumes the drill routes; reuses the quiz drag-dot code path for the shift step (`pointerToData` from graph.js).
- Step 1 (label): a tray of `options` chips. Tap a chip, then tap a slot (Enter or Space work as tap) to place it; dragging also works. "Check" posts placements and marks each slot right or wrong.
- Step 2 (shift): the scenario, then drag the dot; show `message` and animate to `after`.
- Step 3 (explain): a textarea with "Two or three sentences: what changed, which curve moved and which way, and what happens to the equilibrium". Show each rubric point as met or missed, with the evidence quoted from the answer. AI-paused and failure messages appear inline, and the drill can continue to "Next question".
- [ ] **Step 1: Failing e2e tests:** a full drill on loanable funds with the e2e fake runner: place labels by tap-tap and get "All labels right"; drag to the right point and get "Right."; submit an explanation and see a score out of 3. The same flow at phone width using taps only. AI paused: explain shows the paused message and Next still works.
- [ ] **Steps 2–5.** Commit `feat(graphs): label, shift and explain drill`.

### Task 9: Graph drills in Today's plan

**Files:** Modify `src/study/mastery.ts` (`PlanKind` adds `"graphs"`; `PlanItem` adds `graphId?: string`; the plan builder adds one graph item per exam whose class has templates), `src/server.ts` (pass stats into the plan input), `public/js/progress.js` (`startPlanStep` handles `"graphs"` → go to `#/learn/graphs` and start a drill on `graphId`); extend `tests/today.test.ts` and e2e.

**Interfaces:** `PlanInput` gains `graphNext?: Record<string, { id: string; title: string } | undefined>` (course → `nextGraphFor` result); the item is `{ kind: "graphs", title: "Graph drill: <title>", detail: "Label it, shift it, explain it, the way the exam asks.", minutes: 10, course, examId, graphId }`, placed after mistakes and before quizzes.
- [ ] **Step 1: Failing tests:** `buildPlan` with `graphNext.ECON300 = { id: "solow", title: "Solow" }` and an ECON300 exam includes that item; without it, no graphs item. e2e: Today shows "Graph drill: …" for the seeded Macro exam, and Start opens the drill.
- [ ] **Steps 2–5.** Commit `feat(graphs): graph drills in Today's plan`.

### Task 10: Real check, go live

- [ ] **Step 1:** Full suite: `npx tsc --noEmit && npx vitest run && npx playwright test`, all passing.
- [ ] **Step 2:** On the dev copy (:3001), one real explain grading for a good answer and one for a weak answer (2 Claude calls). Expect the good one at 3/3 with quoted evidence and the weak one lower.
- [ ] **Step 3:** Screenshots of the list, a graph page, each drill step and the phone view.
- [ ] **Step 4:** Go live with the routine (idle check, backup, `git tag before-graphs-lib`, `merge --ff-only`, `npm install`, restart :3000 and :3100, smoke test `GET /api/graphs?course=ECON300` → 8 graphs).
- [ ] **Step 5:** Tell Sean: DAD-DAS labels wait for his worksheet; ask before pushing.
