import { makeSpec, n, type GraphTemplate, type Params } from "./types.js";

/**
 * The dynamic AD-AS model (output Y, inflation π, real interest rate r) with adaptive expectations, Eπ = last period's π.
 *   Demand:  Y = Ȳ − α(r − ρ) + ε
 *   Taylor rule and Fisher: r = ρ + θπ(π − π*) + θY(Y − Ȳ)
 *   DAD (both together): Y = Ȳ − A(π − π*) + Bε, with A = αθπ / (1 + αθY), B = 1 / (1 + αθY)
 *   DAS: π = π₋₁ + φ(Y − Ȳ) + v
 * Standard textbook numbers: Ȳ = 100, π* = 2, α = 1, ρ = 2, φ = 0.25, θπ = θY = 0.5.
 */
const AB = (p: Params) => ({ A: (p.alpha * p.thpi) / (1 + p.alpha * p.thy), B: 1 / (1 + p.alpha * p.thy) });

export interface Period { t: number; Y: number; pi: number; r: number }

/** The economy period by period after a shock that lasts `periods` periods (default 1), starting from the steady state. */
export function simulate(p: Params, shock: { eps?: number; v?: number; periods?: number }, n: number): Period[] {
  const { A, B } = AB(p);
  const last = shock.periods ?? 1;
  const out: Period[] = [];
  let prev = p.pistar;
  for (let t = 0; t < n; t++) {
    const eps = t < last ? shock.eps ?? 0 : 0;
    const v = t < last ? shock.v ?? 0 : 0;
    const pi = (prev + p.phi * A * p.pistar + p.phi * B * eps + v) / (1 + p.phi * A);
    const gap = -A * (pi - p.pistar) + B * eps;
    out.push({ t, Y: p.Ybar + gap, pi, r: p.rho + p.thpi * (pi - p.pistar) + p.thy * gap });
    prev = pi;
  }
  return out;
}

export const DADAS: GraphTemplate = {
  id: "dadas",
  title: "Dynamic AD-AS",
  subject: "macro",
  labelsUnconfirmed: true,
  params: [
    { name: "Ybar", base: 100, min: 100, max: 100 },
    { name: "pistar", base: 2, min: 2, max: 2 },
    { name: "alpha", base: 1, min: 0.9, max: 1.1 },
    { name: "rho", base: 2, min: 2, max: 2 },
    { name: "phi", base: 0.25, min: 0.22, max: 0.28 },
    { name: "thpi", base: 0.5, min: 0.45, max: 0.55 },
    { name: "thy", base: 0.5, min: 0.45, max: 0.55 },
    { name: "piPrev", base: 2, min: 2, max: 2 },
    { name: "eps", base: 0, min: 0, max: 0 },
    { name: "v", base: 0, min: 0, max: 0 },
  ],
  facts: [
    { id: "three", text: "The model tracks three things each period: output (or the output gap), inflation and the real interest rate.", search: "dynamic model output gap inflation real interest rate" },
    { id: "dad", text: "DAD slopes down: higher inflation makes the central bank raise the real rate (Taylor rule), which cuts demand.", search: "Taylor rule central bank raises rates demand" },
    { id: "das", text: "DAS slopes up and sits at last period's inflation: with adaptive expectations, firms expect inflation to stay where it was.", search: "adaptive expectations last period inflation" },
    { id: "demand-shock", text: "A demand shock (ε) moves DAD. When it ends, DAD moves back, but DAS has moved with inflation, so the economy takes many periods to return.", search: "demand shock dynamics persistence" },
    { id: "cost-shock", text: "A cost shock (v) moves DAS up: inflation rises, the central bank raises rates, output falls, then a slow crawl back with no overshoot.", search: "cost shock inflation rises central bank raises rates" },
  ],
  spec(p, after) {
    return makeSpec({
      x: { label: "Output (Y)", min: 98, max: 102 },
      y: { label: "Inflation (π)", min: 0, max: 4 },
      curves: (q) => {
        const { A, B } = AB(q);
        return [
          { label: "DAD", of: "y", expr: `${n(q.pistar)} - (x - ${n(q.Ybar + B * q.eps)}) / ${n(A)}` },
          { label: "DAS", of: "y", expr: `${n(q.piPrev + q.v)} + ${n(q.phi)} * (x - ${n(q.Ybar)})` },
        ];
      },
      points: [{ label: "E", on: ["DAD", "DAS"] }],
    }, p, after);
  },
  shocks: [
    {
      id: "demand-falls",
      label: "Demand falls for one period",
      scenario: "Spending drops for one period (a demand shock ε of −1), then returns to normal. Show the impact period on the dynamic AD-AS graph.",
      apply: (p) => ({ ...p, eps: -1 }),
      moves: [{ curve: "DAD", move: "left" }],
      effects: { x: "down", y: "down" },
      rubric: [
        "Lower spending cuts demand at every inflation rate",
        "DAD shifts left while DAS stays put in the impact period",
        "Output and inflation both fall; next period DAS sits lower because expected inflation fell, so recovery takes many periods",
      ],
    },
    {
      id: "cost-shock",
      label: "Cost shock",
      scenario: "Energy costs jump for one period (a cost shock v of 1). Show the impact period on the dynamic AD-AS graph.",
      apply: (p) => ({ ...p, v: 1 }),
      moves: [{ curve: "DAS", move: "up" }],
      effects: { x: "down", y: "up" },
      rubric: [
        "Higher costs push inflation up at every level of output",
        "DAS shifts up while DAD stays put",
        "Inflation rises, the central bank raises the real rate, and output falls; then a slow crawl back with no overshoot",
      ],
    },
  ],
};
