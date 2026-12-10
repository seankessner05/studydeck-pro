import { makeSpec, n, type GraphTemplate } from "./types.js";

/** The single upward-sloping AS curve, P = EP + (Y − Ȳ)/a, with AD from the quantity equation. */
export const ASUPPLY: GraphTemplate = {
  id: "asupply",
  title: "Upward-sloping AS",
  subject: "macro",
  labelsUnconfirmed: false,
  params: [
    { name: "EP", base: 1, min: 0.95, max: 1.05 },
    { name: "Ybar", base: 5000, min: 5000, max: 5000 },
    { name: "a", base: 5000, min: 4500, max: 5500 },
    { name: "M", base: 1000, min: 950, max: 1050 },
    { name: "V", base: 5, min: 5, max: 5 },
  ],
  facts: [
    { id: "replaces", text: "One upward-sloping AS curve replaces the horizontal short-run and vertical long-run curves.", search: "aggregate supply upward sloping curve" },
    { id: "gap", text: "Output above potential (a positive output gap, Y − Ȳ > 0) comes with prices above what was expected.", search: "output gap expected price level" },
    { id: "expected", text: "The expected price level EP sets where the curve sits: a higher EP shifts AS up.", search: "expected price level shifts aggregate supply" },
    { id: "models", text: "Sticky prices or imperfect information both give the same upward slope.", search: "sticky price model imperfect information" },
  ],
  spec(p, after) {
    return makeSpec({
      x: { label: "Output (Y)", min: 2000, max: 8000 },
      y: { label: "Price level (P)", min: 0, max: 2 },
      curves: (q) => [
        { label: "AD", of: "y", expr: `${n(q.M * q.V)} / x` },
        { label: "AS", of: "y", expr: `${n(q.EP)} + (x - ${n(q.Ybar)}) / ${n(q.a)}` },
      ],
      points: [{ label: "E", on: ["AD", "AS"] }],
    }, p, after);
  },
  shocks: [
    {
      id: "expected-price-rises",
      label: "Expected prices rise",
      scenario: "Firms and workers start expecting prices 30% higher than before. Show the effect on the AD-AS graph.",
      apply: (p) => ({ ...p, EP: p.EP * 1.3 }),
      moves: [{ curve: "AS", move: "up" }],
      effects: { x: "down", y: "up" },
      rubric: [
        "A higher expected price level raises the prices firms set at every level of output",
        "The AS curve shifts up (left)",
        "The price level rises and output falls: stagflation",
      ],
    },
    {
      id: "demand-rises",
      label: "Demand rises",
      scenario: "The money supply rises by 25%, raising demand. Show the effect on the AD-AS graph.",
      apply: (p) => ({ ...p, M: p.M * 1.25 }),
      moves: [{ curve: "AD", move: "right" }],
      effects: { x: "up", y: "up" },
      rubric: [
        "More money raises spending at every price level",
        "AD shifts right along the upward-sloping AS curve",
        "Output and the price level both rise in the short run",
      ],
    },
  ],
};
