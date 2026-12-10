import { makeSpec, n, type GraphTemplate } from "./types.js";

/** The labor market with Y = A·K^0.5·L^0.5: labor demand is the marginal product of labor, W/P = 0.5·A·√(K/L). */
export const LABOR: GraphTemplate = {
  id: "labor",
  title: "Labor market",
  subject: "macro",
  labelsUnconfirmed: false,
  params: [
    { name: "A", base: 4, min: 3.5, max: 4.5 },
    { name: "K", base: 100, min: 85, max: 115 },
    { name: "c", base: 0.1, min: 0.09, max: 0.11 },
    { name: "shift", base: 0, min: 0, max: 0 },
  ],
  facts: [
    { id: "demand", text: "Firms hire until the marginal product of labor equals the real wage (MPL = W/P), so labor demand LD is the MPL curve.", search: "labor demand marginal product real wage" },
    { id: "slopes", text: "LD slopes down because each extra worker adds less output (diminishing marginal product).", search: "diminishing marginal product labor" },
    { id: "shifters", text: "More technology (A) or more capital (K) raises the MPL at every L, so LD shifts up.", search: "technology capital labor demand shifts up" },
    { id: "supply", text: "Labor supply LS shows how much people want to work at each real wage; more workers shift it right.", search: "labor supply shift real wage" },
  ],
  spec(p, after) {
    return makeSpec({
      x: { label: "Labor (L)", min: 0, max: 80 },
      y: { label: "Real wage (W/P)", min: 0, max: 10 },
      curves: (q) => [
        { label: "LD", of: "y", expr: `${n(0.5 * q.A)} * sqrt(${n(q.K)} / x)` },
        { label: "LS", of: "y", expr: q.shift ? `${n(q.c)} * (x - ${n(q.shift)})` : `${n(q.c)} * x` },
      ],
      points: [{ label: "E", on: ["LD", "LS"] }],
    }, p, after);
  },
  shocks: [
    {
      id: "technology-rises",
      label: "Technology improves",
      scenario: "A new technology raises total factor productivity A by half. Show the effect in the labor market.",
      apply: (p) => ({ ...p, A: p.A * 1.5 }),
      moves: [{ curve: "LD", move: "up" }],
      effects: { x: "up", y: "up" },
      rubric: [
        "Better technology raises the marginal product of labor at every level of employment",
        "Labor demand LD shifts up (out)",
        "The real wage rises and employment rises",
      ],
    },
    {
      id: "capital-rises",
      label: "Capital rises",
      scenario: "Firms install more machines: the capital stock K doubles. Show the effect in the labor market.",
      apply: (p) => ({ ...p, K: p.K * 2 }),
      moves: [{ curve: "LD", move: "up" }],
      effects: { x: "up", y: "up" },
      rubric: [
        "More capital per worker raises the marginal product of labor",
        "Labor demand LD shifts up (out)",
        "The real wage rises and employment rises",
      ],
    },
    {
      id: "labor-supply-rises",
      label: "Labor supply rises",
      scenario: "Immigration adds workers: at every real wage, 10 more people want to work. Show the effect in the labor market.",
      apply: (p) => ({ ...p, shift: 10 }),
      moves: [{ curve: "LS", move: "right" }],
      effects: { x: "up", y: "down" },
      rubric: [
        "More people want to work at every real wage",
        "Labor supply LS shifts right",
        "The real wage falls and employment rises, moving down along LD",
      ],
    },
  ],
};
