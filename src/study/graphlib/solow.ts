import { makeSpec, n, type GraphTemplate } from "./types.js";

/** The Solow diagram per worker, with f(k) = √k: k* is where saving sf(k) just covers break-even investment (δ+n)k. */
export const SOLOW: GraphTemplate = {
  id: "solow",
  title: "Solow model",
  subject: "macro",
  labelsUnconfirmed: false,
  params: [
    { name: "s", base: 0.3, min: 0.25, max: 0.35 },
    { name: "delta", base: 0.04, min: 0.035, max: 0.045 },
    { name: "pop", base: 0.02, min: 0.015, max: 0.025 },
  ],
  facts: [
    { id: "per-worker", text: "Everything is per worker: k is capital per worker and y = f(k) is output per worker.", search: "per worker capital output production function" },
    { id: "gain", text: "Investment per worker is saving: sf(k). It's the gain to the capital stock each period.", search: "investment saving gain capital accumulation" },
    { id: "loss", text: "Break-even investment (δ+n)k is the loss: capital wearing out plus capital spread over new workers.", search: "depreciation population growth loss break-even" },
    { id: "steady", text: "At the steady state k*, gain equals loss: sf(k*) = (δ+n)k*, so k stops changing.", search: "steady state gain equals loss" },
    { id: "golden", text: "A higher saving rate raises k* and y*, but consumption per worker is highest only at the golden rule level of capital.", search: "golden rule consumption saving rate" },
  ],
  spec(p, after) {
    return makeSpec({
      x: { label: "Capital per worker (k)", min: 0, max: 50 },
      y: { label: "Output, investment per worker", min: 0, max: 8 },
      curves: (q) => [
        { label: "f(k)", of: "y", expr: "sqrt(x)" },
        { label: "sf(k)", of: "y", expr: `${n(q.s)} * sqrt(x)` },
        { label: "(δ+n)k", of: "y", expr: `${n(q.delta + q.pop)} * x` },
      ],
      points: [{ label: "k*", on: ["sf(k)", "(δ+n)k"] }],
    }, p, after);
  },
  shocks: [
    {
      id: "saving-rises",
      label: "Saving rate rises",
      scenario: "The saving rate rises by 10 percentage points. Show what happens to the steady state on the Solow diagram.",
      apply: (p) => ({ ...p, s: p.s + 0.1 }),
      moves: [{ curve: "sf(k)", move: "up" }],
      effects: { x: "up", y: "up" },
      rubric: [
        "A higher saving rate means more investment per worker at every level of k",
        "The sf(k) curve shifts up while (δ+n)k stays put",
        "At the old k* investment now exceeds break-even investment, so k grows to a higher k* (and output per worker rises)",
      ],
    },
    {
      id: "population-growth-rises",
      label: "Population growth rises",
      scenario: "Population growth n doubles. Show what happens to the steady state on the Solow diagram.",
      apply: (p) => ({ ...p, pop: p.pop * 2 }),
      moves: [{ curve: "(δ+n)k", move: "steeper" }],
      effects: { x: "down", y: "down" },
      rubric: [
        "Faster population growth means more new workers to equip with capital each period",
        "The break-even line (δ+n)k gets steeper while sf(k) stays put",
        "At the old k* investment no longer covers break-even investment, so k falls to a lower k* (and output per worker falls)",
      ],
    },
    {
      id: "depreciation-rises",
      label: "Depreciation rises",
      scenario: "Capital wears out faster: the depreciation rate δ rises by 2 percentage points. Show the effect on the Solow diagram.",
      apply: (p) => ({ ...p, delta: p.delta + 0.02 }),
      moves: [{ curve: "(δ+n)k", move: "steeper" }],
      effects: { x: "down", y: "down" },
      rubric: [
        "Faster depreciation means more capital wears out each period",
        "The break-even line (δ+n)k gets steeper while sf(k) stays put",
        "Investment no longer covers the loss at the old k*, so capital per worker falls to a lower k* (and output per worker falls)",
      ],
    },
  ],
};
