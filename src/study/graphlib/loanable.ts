import { makeSpec, n, type GraphTemplate, type Params } from "./types.js";

/** National saving: what's left of output after consumption and government spending. Saving doesn't depend on r here. */
const saving = (p: Params) => p.Y - p.a - p.mpc * (p.Y - p.T) - p.G;

export const LOANABLE: GraphTemplate = {
  id: "loanable",
  title: "Loanable funds",
  subject: "macro",
  labelsUnconfirmed: false,
  params: [
    { name: "Y", base: 5000, min: 4000, max: 6000 },
    { name: "a", base: 250, min: 150, max: 350 },
    { name: "mpc", base: 0.75, min: 0.65, max: 0.85 },
    { name: "T", base: 1000, min: 800, max: 1200 },
    { name: "G", base: 1000, min: 800, max: 1200 },
    { name: "I0", base: 1000, min: 900, max: 1100 },
    { name: "d", base: 50, min: 40, max: 60 },
  ],
  facts: [
    { id: "saving", text: "National saving (S) is output left after consumption and government spending: S = Y − C(Y − T) − G.", search: "national saving consumption government spending" },
    { id: "vertical", text: "Saving doesn't depend on the real interest rate here, so the S line is vertical.", search: "saving vertical interest rate" },
    { id: "investment", text: "Investment falls as the real interest rate rises (borrowing costs more), so I(r) slopes down.", search: "investment decreasing function real interest rate" },
    { id: "clears", text: "The real interest rate adjusts until saving equals investment.", search: "loanable funds market real interest rate clears" },
    { id: "shifters", text: "Fiscal policy moves S (more G or lower taxes means less saving); a burst of investment demand moves I(r).", search: "fiscal policy saving crowding out investment" },
  ],
  spec(p, after) {
    return makeSpec({
      x: { label: "Saving, Investment (S, I)", min: 0, max: 1500 },
      y: { label: "Real interest rate (r)", min: 0, max: 10 },
      curves: (q) => [
        { label: "S", of: "x", expr: n(saving(q)) },
        { label: "I(r)", of: "y", expr: `(${n(q.I0)} - x) / ${n(q.d)}` },
      ],
      points: [{ label: "E", on: ["S", "I(r)"] }],
    }, p, after);
  },
  shocks: [
    {
      id: "taxes-rise",
      label: "Taxes rise",
      scenario: "The government raises taxes by 200 and keeps its spending the same. Show the effect in the loanable funds market.",
      apply: (p) => ({ ...p, T: p.T + 200 }),
      moves: [{ curve: "S", move: "right" }],
      effects: { x: "up", y: "down" },
      rubric: [
        "Higher taxes cut consumption by only part of the tax (the MPC times the tax rise), so national saving rises",
        "The saving line S shifts right",
        "The real interest rate falls, and investment rises along the I(r) curve",
      ],
    },
    {
      id: "spending-rises",
      label: "Government spending rises",
      scenario: "Government spending rises by 200 with taxes unchanged. Show the effect in the loanable funds market.",
      apply: (p) => ({ ...p, G: p.G + 200 }),
      moves: [{ curve: "S", move: "left" }],
      effects: { x: "down", y: "up" },
      rubric: [
        "More government spending with the same taxes lowers public saving, so national saving falls",
        "The saving line S shifts left",
        "The real interest rate rises and investment falls (crowding out)",
      ],
    },
    {
      id: "investment-demand-rises",
      label: "Investment demand rises",
      scenario: "A new technology makes firms want to invest more at every interest rate. Show the effect in the loanable funds market.",
      apply: (p) => ({ ...p, I0: p.I0 + 200 }),
      moves: [{ curve: "I(r)", move: "right" }],
      effects: { x: "same", y: "up" },
      rubric: [
        "Firms want to invest more at every real interest rate",
        "The investment curve I(r) shifts right (out)",
        "Because saving is fixed, only the real interest rate rises; the amount saved and invested stays the same",
      ],
    },
  ],
};
