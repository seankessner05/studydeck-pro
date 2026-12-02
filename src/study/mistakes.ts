import { randomUUID } from "node:crypto";
import type { Db } from "../library/db.js";
import { compute, numbersClose, type Given, type Step } from "./problemgen.js";

/**
 * The mistake review deck. A first-try miss on a quiz question (drag questions too) or a practice problem lands here
 * and comes back after 1, 3 and 7 days; three right answers in a row clear it, and a miss starts it over. Practice
 * problems come back with new numbers, made by code: the givens change, every step is recomputed by the app's own
 * calculator, and the numbers in the question are rewritten, so the method has to be redone, not remembered.
 */

export type MistakeKind = "question" | "problem";
const DAY = 86_400_000;
const INTERVALS = [1, 3, 7];
export const CLEAR_AFTER = 3;

export function recordMiss(db: Db, o: { kind: MistakeKind; refId: string; course: string; noteId: string | null }, now = new Date()): void {
  const t = now.getTime();
  const row = db.prepare("SELECT id FROM mistakes WHERE kind = ? AND ref_id = ?").get(o.kind, o.refId) as { id: number } | undefined;
  if (row) {
    db.prepare("UPDATE mistakes SET due_at = ?, interval_days = ?, streak = 0, misses = misses + 1, cleared_at = NULL WHERE id = ?").run(t + INTERVALS[0] * DAY, INTERVALS[0], row.id);
  } else {
    db.prepare("INSERT INTO mistakes (kind, ref_id, course, note_id, first_missed, due_at, interval_days) VALUES (?, ?, ?, ?, ?, ?, ?)").run(o.kind, o.refId, o.course, o.noteId, t, t + INTERVALS[0] * DAY, INTERVALS[0]);
  }
}

/**
 * An answer to something that may be in the deck. A miss always sends it back to the start; a right answer only
 * counts when it was due (answering it early in an ordinary quiz doesn't skip the wait).
 */
export function recordReview(db: Db, o: { kind: MistakeKind; refId: string; correct: boolean; firstTry: boolean; course: string; noteId: string | null }, now = new Date()): void {
  if (!o.firstTry) return; // the second go within the same run is practice, not evidence
  const row = db.prepare("SELECT id, due_at, streak FROM mistakes WHERE kind = ? AND ref_id = ? AND cleared_at IS NULL").get(o.kind, o.refId) as { id: number; due_at: number; streak: number } | undefined;
  if (!o.correct) return recordMiss(db, o, now);
  if (!row || row.due_at > now.getTime()) return;
  const streak = row.streak + 1;
  if (streak >= CLEAR_AFTER) {
    db.prepare("UPDATE mistakes SET streak = ?, cleared_at = ? WHERE id = ?").run(streak, now.getTime(), row.id);
    return;
  }
  const days = INTERVALS[Math.min(streak, INTERVALS.length - 1)];
  db.prepare("UPDATE mistakes SET streak = ?, interval_days = ?, due_at = ? WHERE id = ?").run(streak, days, now.getTime() + days * DAY, row.id);
}

export interface MistakeCounts {
  dueQuestions: number;
  dueProblems: number;
  open: number;
  cleared: number;
}

const scopeOf = (course: string) => (course === "all" ? { sql: "1=1", args: [] as string[] } : { sql: "course = ?", args: [course] });

export function mistakeCounts(db: Db, course: string, now = new Date(), noteIds?: string[]): MistakeCounts {
  const sc = scopeOf(course);
  const rows = db.prepare(`SELECT kind, due_at, cleared_at, note_id FROM mistakes WHERE ${sc.sql}`).all(...sc.args) as { kind: string; due_at: number; cleared_at: number | null; note_id: string | null }[];
  const inScope = rows.filter((r) => !noteIds || (r.note_id && noteIds.includes(r.note_id)));
  const due = inScope.filter((r) => r.cleared_at === null && r.due_at <= now.getTime());
  return {
    dueQuestions: due.filter((r) => r.kind === "question").length,
    dueProblems: due.filter((r) => r.kind === "problem").length,
    open: inScope.filter((r) => r.cleared_at === null).length,
    cleared: inScope.filter((r) => r.cleared_at !== null).length,
  };
}

/** Ids of what is due, oldest first. */
export function dueIds(db: Db, kind: MistakeKind, course: string, now = new Date(), limit = 20): string[] {
  const sc = scopeOf(course);
  return (db.prepare(`SELECT ref_id FROM mistakes WHERE kind = ? AND cleared_at IS NULL AND due_at <= ? AND ${sc.sql} ORDER BY due_at LIMIT ?`).all(kind, now.getTime(), ...sc.args, limit) as { ref_id: string }[]).map((r) => r.ref_id);
}

// ---------- new numbers for a practice problem ----------

interface Token {
  start: number;
  end: number;
  value: number;
  /** written with a % sign */
  percent: boolean;
  /** written as 100 times the given (0.25 written as 25 or 25%) */
  scaled?: boolean;
  dollars: boolean;
  commas: boolean;
  decimals: number;
}

/** The numbers written in a problem's text, with how each is written. */
function numberTokens(text: string): Token[] {
  const out: Token[] = [];
  for (const m of text.matchAll(/(\$)?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?|\.\d+)(\s?%)?/g)) {
    const raw = m[2];
    const value = Number(raw.replace(/,/g, ""));
    out.push({ start: m.index!, end: m.index! + m[0].length, value, percent: !!m[3], dollars: !!m[1], commas: raw.includes(","), decimals: raw.includes(".") ? raw.split(".")[1].length : 0 });
  }
  return out;
}

const same = (a: number, b: number) => Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b));

/** A new value close to the old one, written the same way (whole numbers stay whole, shares stay between 0 and 1). */
function nudge(v: number, t: Token, rand: () => number): number {
  const share = v > 0 && v < 1;
  const lo = share ? 0.85 : 0.7, hi = share ? 1.15 : 1.3;
  for (let k = 0; k < 20; k++) {
    let f = lo + rand() * (hi - lo);
    if (Math.abs(f - 1) < 0.07) continue;
    let n = v * f;
    const shown = t.scaled ? n * 100 : n;
    const places = t.decimals;
    // keep round numbers round: 200 stays a multiple of 10, 1,500 a multiple of 100
    const zeros = places === 0 ? (String(Math.round(Math.abs(t.scaled ? v * 100 : v))).match(/0+$/)?.[0].length ?? 0) : 0;
    const step = places ? Math.pow(10, -places) : Math.pow(10, Math.min(zeros, 3));
    const rounded = Math.round(shown / step) * step;
    n = t.scaled ? rounded / 100 : rounded;
    n = Number(n.toFixed(10));
    if (share) n = Math.min(0.95, Math.max(0.05, n));
    if (n !== v && n !== 0 && Math.sign(n) === Math.sign(v)) return n;
    f = 1;
  }
  return v;
}

function write(n: number, t: Token): string {
  const shown = t.scaled ? n * 100 : n;
  let s = t.decimals ? shown.toFixed(t.decimals) : String(Math.round(shown));
  if (t.commas) s = Number(s).toLocaleString("en-US", { minimumFractionDigits: t.decimals, maximumFractionDigits: t.decimals });
  return `${t.dollars ? "$" : ""}${s}${t.percent ? "%" : ""}`;
}

export interface Variant {
  stem: string;
  givens: Given[];
  steps: Step[];
  answer: number;
}

/**
 * The same problem with new numbers, or undefined when that can't be done safely: a given that isn't written exactly
 * once in the text, a number in the text that isn't a given (it might be derived from them, and would go stale), or new
 * numbers that make a step fail or the answer change sign.
 */
export function mutateProblem(p: { stem: string; givens: Given[]; steps: Step[]; answer: number }, rand: () => number = Math.random): Variant | undefined {
  const tokens = numberTokens(p.stem);
  const owner = new Map<Token, Given>();
  for (const g of p.givens) {
    const hits = tokens.filter((t) => same(t.percent ? t.value / 100 : t.value, Math.abs(g.value)) || (!t.percent && same(t.value, Math.abs(g.value) * 100) && Math.abs(g.value) < 1));
    if (hits.length !== 1 || owner.has(hits[0])) return undefined;
    owner.set(hits[0], g);
  }
  // any other sizeable number in the text could depend on the givens: leave such a problem as it is
  if (tokens.some((t) => !owner.has(t) && (t.value >= 10 || t.decimals > 0))) return undefined;
  for (let attempt = 0; attempt < 20; attempt++) {
    const scaledOf = (t: Token, g: Given) => t.percent || (same(t.value, Math.abs(g.value) * 100) && Math.abs(g.value) < 1);
    const givens = p.givens.map((g) => {
      const t = [...owner.entries()].find(([, x]) => x === g)![0];
      return { ...g, value: Math.sign(g.value || 1) * nudge(Math.abs(g.value), { ...t, scaled: scaledOf(t, g) }, rand) };
    });
    const scope: Record<string, number> = Object.fromEntries(givens.map((g) => [g.name, g.value]));
    const steps: Step[] = [];
    let ok = true;
    for (const s of p.steps) {
      const r = compute(s.expr, scope);
      if ("error" in r || !Number.isFinite(r.value) || Math.abs(r.value) > 1e12) { ok = false; break; }
      scope[s.name] = r.value;
      steps.push({ ...s, value: r.value });
    }
    if (!ok) continue;
    const answer = steps[steps.length - 1].value;
    if (Math.sign(answer) !== Math.sign(p.answer) || numbersClose(answer, p.answer)) continue;
    // rewrite the text from the end, so earlier positions stay valid
    let stem = p.stem;
    for (const [t, g] of [...owner.entries()].sort((a, b) => b[0].start - a[0].start)) {
      const ng = givens.find((x) => x.name === g.name)!;
      stem = stem.slice(0, t.start) + write(Math.abs(ng.value), { ...t, scaled: scaledOf(t, g) }) + stem.slice(t.end);
    }
    return { stem, givens, steps, answer };
  }
  return undefined;
}

/** Save a variant so it can be answered and checked like the original. Its id starts with "v-". */
export function saveVariant(db: Db, problemId: string, v: Variant, now = new Date()): string {
  const id = `v-${randomUUID()}`;
  db.prepare("INSERT INTO problem_variants (id, problem_id, stem, givens, steps, answer, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, problemId, v.stem, JSON.stringify(v.givens), JSON.stringify(v.steps), v.answer, now.getTime());
  return id;
}

/**
 * Fill the deck from answers given before it existed: every first-try answer, oldest first, goes through the same rules
 * as a live one (a miss joins the deck, a right answer only moves it along when it was due). Anything already in the
 * deck is left alone, so running this twice changes nothing. Returns how many entries it added.
 */
export function backfillMistakes(db: Db): { questions: number; problems: number } {
  const known = new Set((db.prepare("SELECT kind || ':' || ref_id k FROM mistakes").all() as { k: string }[]).map((r) => r.k));
  const rows = db.prepare(`
    SELECT 'question' kind, a.question_id ref_id, a.correct, a.answered_at, q.course, q.note_id
      FROM quiz_answers a JOIN questions q ON q.id = a.question_id WHERE a.attempt = 1
    UNION ALL
    SELECT 'problem', a.problem_id, a.correct, a.answered_at, p.course, p.note_id
      FROM problem_attempts a JOIN problems p ON p.id = a.problem_id WHERE a.attempt = 1
    ORDER BY answered_at`).all() as { kind: MistakeKind; ref_id: string; correct: number; answered_at: number; course: string; note_id: string | null }[];
  const added = { questions: 0, problems: 0 };
  db.exec("BEGIN");
  try {
    for (const r of rows) {
      if (known.has(`${r.kind}:${r.ref_id}`)) continue;
      const had = db.prepare("SELECT 1 FROM mistakes WHERE kind = ? AND ref_id = ?").get(r.kind, r.ref_id);
      recordReview(db, { kind: r.kind, refId: r.ref_id, correct: r.correct === 1, firstTry: true, course: r.course, noteId: r.note_id }, new Date(r.answered_at));
      if (!had && db.prepare("SELECT 1 FROM mistakes WHERE kind = ? AND ref_id = ?").get(r.kind, r.ref_id)) added[r.kind === "question" ? "questions" : "problems"]++;
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return added;
}
