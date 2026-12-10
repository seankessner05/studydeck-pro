import { makeSpec, n, type GraphTemplate, type Params } from "./types.js";

/**
 * IS-LM with C = a + mpc(Y − T), I = I0 − d·r and real money demand L = e·Y − f·r.
 * IS (goods market): r = (a − mpc·T + I0 + G − (1 − mpc)·Y) / d.  LM (money market): r = (e·Y − M/P) / f.
 */
const isExpr = (q: Params) => `(${n(q.a - q.mpc * q.T + q.I0 + q.G)} - ${n(1 - q.mpc)} * x) / ${n(q.d)}`;
const lmExpr = (q: Params) => `(${n(q.e)} * x - ${n(q.MP)}) / ${n(q.f)}`;

export const ISLM: GraphTemplate = {
  id: "islm",
  title: "IS-LM",
  subject: "macro",
  labelsUnconfirmed: false,
  params: [
    { name: "a", base: 250, min: 200, max: 300 },
    { name: "mpc", base: 0.75, min: 0.7, max: 0.8 },
    { name: "T", base: 1000, min: 900, max: 1100 },
    { name: "I0", base: 1000, min: 900, max: 1100 },
    { name: "G", base: 1000, min: 900, max: 1100 },
    { name: "d", base: 50, min: 45, max: 55 },
    { name: "MP", base: 1000, min: 900, max: 1100 },
    { name: "e", base: 0.5, min: 0.45, max: 0.55 },
    { name: "f", base: 100, min: 90, max: 110 },
  ],
  facts: [
    { id: "is", text: "The IS curve is every (Y, r) where the goods market clears. It slopes down: a lower r raises investment and so output.", search: "IS curve goods market equilibrium investment interest rate" },
    { id: "lm", text: "The LM curve is every (Y, r) where the money market clears. It slopes up: more output raises money demand, which pushes r up.", search: "LM curve money market liquidity preference" },
    { id: "fiscal", text: "Fiscal policy moves IS: more G or lower taxes shift it right.", search: "fiscal policy IS shift government spending taxes" },
    { id: "monetary", text: "Monetary policy moves LM: more money (higher M/P) shifts it right, or down.", search: "monetary policy LM shift money supply" },
    { id: "equilibrium", text: "The short-run equilibrium is where IS and LM cross: both markets clear at once.", search: "IS-LM equilibrium short run" },
  ],
  spec(p, after) {
    return makeSpec({
      x: { label: "Output (Y)", min: 0, max: 6000 },
      y: { label: "Real interest rate (r)", min: 0, max: 20 },
      curves: (q) => [
        { label: "IS", of: "y", expr: isExpr(q) },
        { label: "LM", of: "y", expr: lmExpr(q) },
      ],
      points: [{ label: "E", on: ["IS", "LM"] }],
    }, p, after);
  },
  shocks: [
    {
      id: "spending-rises",
      label: "Government spending rises",
      scenario: "The government raises spending G by 200, holding taxes and the money supply fixed. Show the effect on the IS-LM graph.",
      apply: (p) => ({ ...p, G: p.G + 200 }),
      moves: [{ curve: "IS", move: "right" }],
      effects: { x: "up", y: "up" },
      rubric: [
        "Higher government spending raises demand for goods at every interest rate",
        "The IS curve shifts right while LM stays put",
        "Output and the real interest rate both rise; the higher r crowds out some investment",
      ],
    },
    {
      id: "taxes-rise",
      label: "Taxes rise",
      scenario: "Taxes rise by 200, holding spending and the money supply fixed. Show the effect on the IS-LM graph.",
      apply: (p) => ({ ...p, T: p.T + 200 }),
      moves: [{ curve: "IS", move: "left" }],
      effects: { x: "down", y: "down" },
      rubric: [
        "Higher taxes lower disposable income, so consumption falls",
        "The IS curve shifts left while LM stays put",
        "Output and the real interest rate both fall",
      ],
    },
    {
      id: "money-supply-rises",
      label: "Money supply rises",
      scenario: "The central bank raises the real money supply M/P by 500. Show the effect on the IS-LM graph.",
      apply: (p) => ({ ...p, MP: p.MP + 500 }),
      moves: [{ curve: "LM", move: "right" }],
      effects: { x: "up", y: "down" },
      rubric: [
        "More real money balances mean the interest rate must fall to make people hold them",
        "The LM curve shifts right (down) while IS stays put",
        "The real interest rate falls, investment rises, and output rises",
      ],
    },
  ],
};
