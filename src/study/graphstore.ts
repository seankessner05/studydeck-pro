import type { Db } from "../library/db.js";
import type { GraphTemplate } from "./graphlib/types.js";

/** Drill attempts and "Looks like class" answers, kept in the study database (migration 15). */

export type DrillStep = "label" | "shift" | "explain";
export interface Attempt { course: string; graphId: string; shockId: string; step: DrillStep; correct: number; detail?: string }
export interface GraphStat { tries: number; right: number; last?: number; confirmed?: "yes" | "no" }

const RECENT = 10;

export function recordAttempt(db: Db, a: Attempt, at = Date.now()): void {
  db.prepare("INSERT INTO graph_attempts (course, graph_id, shock_id, step, correct, detail, at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(a.course, a.graphId, a.shockId, a.step, a.correct, a.detail ?? null, at);
}

export function setConfirm(db: Db, course: string, graphId: string, verdict: "yes" | "no", comment?: string, at = Date.now()): void {
  db.prepare("INSERT OR REPLACE INTO graph_confirms (course, graph_id, verdict, comment, at) VALUES (?, ?, ?, ?, ?)")
    .run(course, graphId, verdict, comment?.slice(0, 500) ?? null, at);
}

/** Label and shift tries per graph (explanations are scored apart), and the latest confirmation. */
export function graphStats(db: Db, course: string): Map<string, GraphStat> {
  const out = new Map<string, GraphStat>();
  const rows = db.prepare("SELECT graph_id AS g, COUNT(*) AS tries, SUM(correct) AS right, MAX(at) AS last FROM graph_attempts WHERE course = ? AND step IN ('label', 'shift') GROUP BY graph_id")
    .all(course) as { g: string; tries: number; right: number; last: number }[];
  for (const r of rows) out.set(r.g, { tries: r.tries, right: r.right, last: r.last });
  const confirms = db.prepare("SELECT graph_id AS g, verdict FROM graph_confirms WHERE course = ?").all(course) as { g: string; verdict: "yes" | "no" }[];
  for (const c of confirms) out.set(c.g, { ...(out.get(c.g) ?? { tries: 0, right: 0 }), confirmed: c.verdict });
  return out;
}

/** What to drill next: a graph never drilled (in exam order), else the lowest share right over its last 10 tries. */
export function nextGraphFor(db: Db, course: string, templates: GraphTemplate[]): GraphTemplate | undefined {
  if (!templates.length) return undefined;
  const stats = graphStats(db, course);
  const fresh = templates.find((t) => !(stats.get(t.id)?.tries));
  if (fresh) return fresh;
  const recent = db.prepare("SELECT correct FROM graph_attempts WHERE course = ? AND graph_id = ? AND step IN ('label', 'shift') ORDER BY at DESC, id DESC LIMIT ?");
  const scored = templates.map((t) => {
    const rows = recent.all(course, t.id, RECENT) as { correct: number }[];
    return { t, share: rows.reduce((s, r) => s + (r.correct ? 1 : 0), 0) / rows.length, last: stats.get(t.id)?.last ?? 0 };
  });
  scored.sort((a, b) => a.share - b.share || a.last - b.last);
  return scored[0].t;
}
