import { buildFigure, judgeDrag, type DragJudgement, type Figure } from "./graphs.js";
import { TEMPLATES, templateById } from "./graphlib/index.js";
import { checkTemplate, shockSpec, type GraphTemplate, type Params } from "./graphlib/types.js";
import type { GradeInput } from "./written.js";

/**
 * The graph drill, the way the exam asks: put the labels on, show the shift, explain it. A question is stateless: the
 * browser gets the numbers and sends them back with each answer, and the server rebuilds the graph from the template to
 * check it. So nothing here trusts the browser beyond numbers that must sit inside each template's own ranges.
 */

export class DrillError extends Error {}

export interface Slot { id: string; kind: "x-axis" | "y-axis" | "curve"; at: [number, number] }
export interface DrillQuestion { graphId: string; shockId: string; params: Params; scenario: string; figure: Figure; slots: Slot[]; options: string[] }

const JITTER = 0.15;
const TRIES = 20;
const sig2 = (v: number) => (v === 0 ? 0 : Number(v.toPrecision(2)));

function template(graphId: string): GraphTemplate {
  const t = templateById(graphId);
  if (!t) throw new DrillError("That graph isn't in the library.");
  return t;
}
function shockOf(t: GraphTemplate, shockId: string) {
  const s = t.shocks.find((x) => x.id === shockId);
  if (!s) throw new DrillError("That change isn't one this graph practises.");
  return s;
}

/** Numbers sent back by the browser: every parameter present, a finite number, inside the template's range. */
export function validParams(t: GraphTemplate, raw: unknown): Params {
  if (!raw || typeof raw !== "object") throw new DrillError("The question's numbers are missing. Start a new question.");
  const r = raw as Record<string, unknown>;
  const out: Params = {};
  for (const s of t.params) {
    const v = r[s.name];
    if (typeof v !== "number" || !Number.isFinite(v)) throw new DrillError("The question's numbers are missing or broken. Start a new question.");
    const slack = 1e-9 * Math.max(1, Math.abs(s.max));
    if (v < s.min - slack || v > s.max + slack) throw new DrillError("The question's numbers are out of range. Start a new question.");
    out[s.name] = v;
  }
  return out;
}

/** Where each label goes, and what belongs there. Slot ids never reveal the answer. */
function slotsFor(t: GraphTemplate, p: Params): { slots: Slot[]; right: Record<string, string> } {
  const g = t.spec(p);
  const fig = buildFigure(g);
  const slots: Slot[] = [
    { id: "x-axis", kind: "x-axis", at: [g.x.max, g.y.min] },
    { id: "y-axis", kind: "y-axis", at: [g.x.min, g.y.max] },
    ...fig.curves.map((c, i) => ({ id: `c${i}`, kind: "curve" as const, at: c.labelAt })),
  ];
  const right: Record<string, string> = { "x-axis": g.x.label, "y-axis": g.y.label };
  g.curves.forEach((c, i) => (right[`c${i}`] = c.label));
  return { slots, right };
}

function shuffle<T>(xs: T[], rand: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** A fresh question: numbers moved up to 15% from the template's, kept only if the graph and this shock still check out. */
export function newDrill(graphId: string, rand: () => number = Math.random, shockId?: string): DrillQuestion {
  const t = template(graphId);
  const shock = shockId ? shockOf(t, shockId) : t.shocks[Math.floor(rand() * t.shocks.length)];
  let params: Params | undefined;
  for (let i = 0; i < TRIES && !params; i++) {
    const p: Params = {};
    for (const s of t.params) p[s.name] = Math.min(s.max, Math.max(s.min, sig2(s.base * (1 + (rand() * 2 - 1) * JITTER))));
    if (checkTemplate(t, p, shock.id).length === 0) params = p;
  }
  params ??= Object.fromEntries(t.params.map((s) => [s.name, s.base]));

  const { slots, right } = slotsFor(t, params);
  const mine = new Set(Object.values(right));
  const others = [...new Set(TEMPLATES.filter((x) => x.id !== t.id).flatMap((x) => x.spec(Object.fromEntries(x.params.map((s) => [s.name, s.base]))).curves.map((c) => c.label)))].filter((l) => !mine.has(l));
  const options = shuffle([...mine, ...shuffle(others, rand).slice(0, 3)], rand);

  const full = buildFigure(t.spec(params));
  const figure: Figure = {
    ...full,
    x: { ...full.x, label: "" },
    y: { ...full.y, label: "" },
    curves: full.curves.map((c) => ({ ...c, label: "" })),
    description: `A graph with ${full.curves.length} curves and the axes unlabeled. Place each label.`,
  };
  return { graphId: t.id, shockId: shock.id, params, scenario: shock.scenario, figure, slots, options };
}

export function checkLabels(q: { graphId: string; params: Params }, placed: Record<string, string>): { correct: boolean; slots: { id: string; given: string; right: string; ok: boolean }[] } {
  const t = template(q.graphId);
  const { slots, right } = slotsFor(t, q.params);
  const out = slots.map((s) => {
    const given = typeof placed?.[s.id] === "string" ? placed[s.id].trim() : "";
    return { id: s.id, given, right: right[s.id], ok: given === right[s.id] };
  });
  return { correct: out.every((s) => s.ok), slots: out };
}

export function judgeShift(q: { graphId: string; shockId: string; params: Params }, point: { x: number; y: number }): DragJudgement & { after: Figure } {
  const t = template(q.graphId);
  shockOf(t, q.shockId);
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new DrillError("Drag the dot to where the new equilibrium is.");
  const g = shockSpec(t, q.shockId, q.params);
  return { ...judgeDrag(g, point), after: buildFigure(g, { showAfter: true }) };
}

export function explainInput(q: { graphId: string; shockId: string }, answer: string): GradeInput {
  const s = shockOf(template(q.graphId), q.shockId);
  return {
    n: 1,
    prompt: `${s.scenario} Explain what changes, which curve moves and which way, and what happens at the equilibrium.`,
    rubric: s.rubric.map((text, i) => ({ id: `p${i + 1}`, text })),
    answer,
  };
}
