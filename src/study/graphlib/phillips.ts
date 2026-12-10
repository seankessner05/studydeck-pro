import { makeSpec, n, type GraphTemplate } from "./types.js";

/** The short-run Phillips curve π = Eπ − β(u − uₙ) + v, with the long-run Phillips curve vertical at uₙ. */
export const PHILLIPS: GraphTemplate = {
  id: "phillips",
  title: "Phillips curve",
  subject: "macro",
  labelsUnconfirmed: false,
  params: [
    { name: "Epi", base: 2, min: 1.5, max: 2.5 },
    { name: "beta", base: 0.5, min: 0.4, max: 0.6 },
    { name: "un", base: 5, min: 4.5, max: 5.5 },
    { name: "v", base: 0, min: 0, max: 0 },
  ],
  facts: [
    { id: "tradeoff", text: "In the short run there's a tradeoff: lower unemployment comes with higher inflation, so PC slopes down.", search: "Phillips curve tradeoff inflation unemployment" },
    { id: "from-as", text: "The Phillips curve is the AS curve written in inflation and unemployment (Okun's law links output and unemployment).", search: "Phillips curve Okun's law aggregate supply" },
    { id: "shifters", text: "Three things shift PC: expected inflation Eπ, the natural rate uₙ, and a cost shock v.", search: "expected inflation natural rate cost shock shift" },
    { id: "long-run", text: "In the long run unemployment returns to the natural rate whatever inflation is, so LRPC is vertical at uₙ.", search: "natural rate of unemployment long run" },
    { id: "sacrifice", text: "Bringing inflation down along PC costs higher unemployment: the sacrifice ratio.", search: "sacrifice ratio disinflation" },
  ],
  spec(p, after) {
    return makeSpec({
      x: { label: "Unemployment rate (u)", min: 0, max: 10 },
      y: { label: "Inflation (π)", min: 0, max: 8 },
      curves: (q) => [
        { label: "PC", of: "y", expr: `${n(q.Epi + q.v)} - ${n(q.beta)} * (x - ${n(q.un)})` },
        { label: "LRPC", of: "x", expr: n(q.un) },
      ],
      points: [{ label: "E", on: ["PC", "LRPC"] }],
    }, p, after);
  },
  shocks: [
    {
      id: "expected-inflation-rises",
      label: "Expected inflation rises",
      scenario: "People come to expect inflation 2 points higher than before. Show the effect on the Phillips curve graph.",
      apply: (p) => ({ ...p, Epi: p.Epi + 2 }),
      moves: [{ curve: "PC", move: "up" }],
      effects: { x: "same", y: "up" },
      rubric: [
        "Higher expected inflation is built into wages and prices",
        "The short-run Phillips curve PC shifts up",
        "At the natural rate of unemployment, inflation is now higher: the tradeoff got worse",
      ],
    },
    {
      id: "cost-shock",
      label: "Cost shock",
      scenario: "An oil price jump raises firms' costs (a cost shock v of 1 point). Show the effect on the Phillips curve graph.",
      apply: (p) => ({ ...p, v: p.v + 1 }),
      moves: [{ curve: "PC", move: "up" }],
      effects: { x: "same", y: "up" },
      rubric: [
        "Higher costs push up prices whatever unemployment is",
        "The short-run Phillips curve PC shifts up",
        "Inflation is higher at every unemployment rate (stagflation if unemployment rises too)",
      ],
    },
    {
      id: "natural-rate-rises",
      label: "Natural rate rises",
      scenario: "Labor market changes raise the natural rate of unemployment by 1 point. Show the effect on the Phillips curve graph.",
      apply: (p) => ({ ...p, un: p.un + 1 }),
      moves: [{ curve: "PC", move: "right" }, { curve: "LRPC", move: "right" }],
      effects: { x: "up", y: "same" },
      rubric: [
        "A higher natural rate means more unemployment is normal even with stable inflation",
        "The long-run Phillips curve LRPC shifts right, and PC shifts right with it",
        "Unemployment settles higher with inflation at expected inflation",
      ],
    },
  ],
};
