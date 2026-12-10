import {
  buildFigure,
  crossing,
  curveMove,
  dragProblem,
  equilibriumShift,
  type AxisSpec,
  type CurveSpec,
  type Effect,
  type GraphSpec,
  type Move,
  type PointSpec,
} from "../graphs.js";

/**
 * Graph templates: the econ graphs written as code. A template turns numbers (parameters) into the engine's GraphSpec,
 * so the curves, crossings and shifts are computed exactly, and no AI draws anything. Facts, scenarios and rubrics are
 * written here in our own words; passages from the owner's notes are found at run time, never stored in the code.
 */

export type Params = Record<string, number>;
export interface ParamSpec { name: string; base: number; min: number; max: number }
/** One thing worth knowing about the graph; `search` is the words used to find a matching passage in the notes. */
export interface Fact { id: string; text: string; search: string }

export interface Shock {
  id: string;
  /** Short name for the picker, e.g. "Taxes rise" */
  label: string;
  /** The drill's prompt */
  scenario: string;
  /** The parameters after the change */
  apply(p: Params): Params;
  /** Which curves move, and how */
  moves: { curve: string; move: Move }[];
  /** What happens to each axis variable at the equilibrium */
  effects: { x: Effect; y: Effect };
  /** Three points a good explanation makes: the cause, which curve moves which way, the effect */
  rubric: string[];
}

export interface GraphTemplate {
  id: string;
  title: string;
  subject: "macro";
  /** True: the page says "Labels not confirmed yet" until the owner confirms it looks like class */
  labelsUnconfirmed: boolean;
  params: ParamSpec[];
  facts: Fact[];
  /** The graph at these parameters; with `after`, each curve that changes carries its moved position */
  spec(p: Params, after?: Params): GraphSpec;
  shocks: Shock[];
}

/** A number as it goes into a curve expression: plain digits, no exponent notation. */
export const n = (v: number): string => {
  const r = Number(v.toPrecision(12));
  return Object.is(r, -0) ? "0" : r.toString().includes("e") ? r.toFixed(12) : r.toString();
};

export interface CurveDef { label: string; of: "x" | "y"; expr: string; dashed?: boolean }

/** Build a spec from curve definitions at p, and (when given) at after: a curve whose expression changes gets "after". */
export function makeSpec(o: { x: AxisSpec; y: AxisSpec; curves: (p: Params) => CurveDef[]; points: PointSpec[]; values?: boolean }, p: Params, after?: Params): GraphSpec {
  const now = o.curves(p);
  const then = after ? o.curves(after) : undefined;
  const curves: CurveSpec[] = now.map((c, i) => {
    const moved = then && then[i].expr !== c.expr ? then[i].expr : undefined;
    return { label: c.label, of: c.of, expr: c.expr, dashed: c.dashed ?? false, ...(moved ? { after: moved } : {}) };
  });
  return { x: o.x, y: o.y, curves, points: o.points, values: o.values ?? false };
}

export const baseParams = (t: GraphTemplate): Params => Object.fromEntries(t.params.map((s) => [s.name, s.base]));

export function shockSpec(t: GraphTemplate, shockId: string, p: Params = baseParams(t)): GraphSpec {
  const s = t.shocks.find((x) => x.id === shockId);
  if (!s) throw new Error(`${t.id} has no shock "${shockId}"`);
  return t.spec(p, s.apply(p));
}

/** Everything that must hold for each shock (or just `onlyShock`) at these parameters. Returns the problems found ([] when sound). */
export function checkTemplate(t: GraphTemplate, p: Params = baseParams(t), onlyShock?: string): string[] {
  const out: string[] = [];
  try {
    const g = t.spec(p);
    buildFigure(g);
    const by = new Map(g.curves.map((c) => [c.label, c]));
    const e = g.points[0];
    crossing(by.get(e.on[0])!, by.get(e.on[1])!, g);
  } catch (err) {
    return [`${t.id}: the graph itself fails: ${(err as Error).message}`];
  }
  for (const s of t.shocks.filter((x) => !onlyShock || x.id === onlyShock)) {
    const where = `${t.id}/${s.id}`;
    try {
      const g = t.spec(p, s.apply(p));
      buildFigure(g, { showAfter: true });
      const why = dragProblem(g);
      if (why) out.push(`${where}: ${why}`);
      const by = new Map(g.curves.map((c) => [c.label, c]));
      for (const m of s.moves) {
        const c = by.get(m.curve);
        if (!c) { out.push(`${where}: no curve ${m.curve}`); continue; }
        const got = curveMove(c, g);
        if (!got.has(m.move)) out.push(`${where}: ${m.curve} should move ${m.move} but moves ${[...got].join("/")}`);
      }
      for (const c of g.curves) if (c.after && !s.moves.some((m) => m.curve === c.label)) out.push(`${where}: ${c.label} moves but the shock doesn't say so`);
      const eq = equilibriumShift(g);
      if (!eq || eq.x !== s.effects.x || eq.y !== s.effects.y) out.push(`${where}: effects should be x ${s.effects.x}, y ${s.effects.y} but are x ${eq?.x}, y ${eq?.y}`);
      if (s.rubric.length !== 3) out.push(`${where}: needs 3 rubric points`);
    } catch (err) {
      out.push(`${where}: ${(err as Error).message}`);
    }
  }
  return out;
}
