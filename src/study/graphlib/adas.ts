import { makeSpec, n, type GraphTemplate } from "./types.js";

/**
 * AD-AS in the short-run/long-run form: AD from the quantity equation (P = M·V / Y), a vertical LRAS at potential
 * output Ȳ and a horizontal SRAS at the fixed price level. The drill's point is the short-run equilibrium (AD meets SRAS).
 */
export const ADAS: GraphTemplate = {
  id: "adas",
  title: "AD-AS (short run and long run)",
  subject: "macro",
  labelsUnconfirmed: false,
  params: [
    { name: "M", base: 1000, min: 900, max: 1100 },
    { name: "V", base: 5, min: 4.5, max: 5.5 },
    { name: "Ybar", base: 5000, min: 5000, max: 5000 },
    { name: "P0", base: 1, min: 0.9, max: 1.1 },
  ],
  facts: [
    { id: "ad", text: "AD comes from the quantity equation MV = PY: with M and V fixed, a higher price level means less output demanded.", search: "aggregate demand quantity equation velocity" },
    { id: "lras", text: "LRAS is vertical at potential output Ȳ: in the long run output is set by capital, labor and technology, not prices.", search: "long-run aggregate supply vertical potential output" },
    { id: "sras", text: "SRAS is horizontal at the current price level: in the short run prices are stuck.", search: "short-run aggregate supply horizontal fixed price" },
    { id: "shifters", text: "More money (M) or faster velocity (V) shifts AD right; a cost shock shifts SRAS up.", search: "AD shifters money velocity supply shock" },
    { id: "long-run", text: "After a shift in AD, prices adjust over time until output is back at Ȳ.", search: "long run price adjustment potential output" },
  ],
  spec(p, after) {
    return makeSpec({
      x: { label: "Output (Y)", min: 0, max: 10000 },
      y: { label: "Price level (P)", min: 0, max: 3 },
      curves: (q) => [
        { label: "AD", of: "y", expr: `${n(q.M * q.V)} / x` },
        { label: "LRAS", of: "x", expr: n(q.Ybar) },
        { label: "SRAS", of: "y", expr: n(q.P0) },
      ],
      points: [{ label: "E", on: ["AD", "SRAS"] }],
    }, p, after);
  },
  shocks: [
    {
      id: "money-rises",
      label: "Money supply rises",
      scenario: "The central bank raises the money supply by 25%. Show the short-run effect on the AD-AS graph.",
      apply: (p) => ({ ...p, M: p.M * 1.25 }),
      moves: [{ curve: "AD", move: "right" }],
      effects: { x: "up", y: "same" },
      rubric: [
        "More money means more spending at every price level",
        "AD shifts right; with prices stuck on SRAS, output rises above Ȳ in the short run",
        "In the long run prices rise until output is back at Ȳ on LRAS",
      ],
    },
    {
      id: "velocity-falls",
      label: "Velocity falls",
      scenario: "People start holding more money and spending it more slowly: velocity V falls by 20%. Show the short-run effect on the AD-AS graph.",
      apply: (p) => ({ ...p, V: p.V * 0.8 }),
      moves: [{ curve: "AD", move: "left" }],
      effects: { x: "down", y: "same" },
      rubric: [
        "Slower velocity means less spending at every price level",
        "AD shifts left; with prices stuck on SRAS, output falls below Ȳ (a recession)",
        "In the long run prices fall until output is back at Ȳ on LRAS",
      ],
    },
    {
      id: "supply-shock",
      label: "Supply shock",
      scenario: "An oil price shock raises firms' costs, pushing the price level up 25%. Show the short-run effect on the AD-AS graph.",
      apply: (p) => ({ ...p, P0: p.P0 * 1.25 }),
      moves: [{ curve: "SRAS", move: "up" }],
      effects: { x: "down", y: "up" },
      rubric: [
        "Higher costs push up the prices firms charge",
        "SRAS shifts up",
        "The price level rises and output falls along AD: stagflation",
      ],
    },
  ],
};
