import { describe, expect, it } from "vitest";
import { crossing } from "../src/study/graphs";
import { baseParams, checkTemplate, shockSpec, type GraphTemplate } from "../src/study/graphlib/types";
import { LOANABLE } from "../src/study/graphlib/loanable";

/** The equilibrium the drill uses (points[0]) before and after a shock. */
function eq(t: GraphTemplate, shockId?: string) {
  const g = shockId ? shockSpec(t, shockId) : t.spec(baseParams(t));
  const p = g.points[0];
  const by = new Map(g.curves.map((c) => [c.label, c]));
  return crossing(by.get(p.on[0])!, by.get(p.on[1])!, g, Boolean(shockId));
}
const near = (a: { x: number; y: number }, b: { x: number; y: number }, tol = 1e-6) => {
  expect(a.x).toBeCloseTo(b.x, -Math.log10(tol));
  expect(a.y).toBeCloseTo(b.y, -Math.log10(tol));
};

describe("graph templates: loanable funds", () => {
  it("base equilibrium is r = 5 at S = I = 750", () => near(eq(LOANABLE), { x: 750, y: 5 }));

  it("names its axes, curves and equilibrium the way the drill expects", () => {
    const g = LOANABLE.spec(baseParams(LOANABLE));
    expect(g.x.label).toBe("Saving, Investment (S, I)");
    expect(g.y.label).toBe("Real interest rate (r)");
    expect(g.curves.map((c) => c.label)).toEqual(["S", "I(r)"]);
    expect(g.points[0]).toMatchObject({ label: "E", on: ["S", "I(r)"] });
  });

  it("taxes up 200 moves S right to 900 and r falls to 2", () => near(eq(LOANABLE, "taxes-rise"), { x: 900, y: 2 }));

  it("every shock passes checkTemplate", () => {
    expect(LOANABLE.shocks.map((s) => s.id)).toEqual(["taxes-rise", "spending-rises", "investment-demand-rises"]);
    expect(checkTemplate(LOANABLE)).toEqual([]);
  });

  it("pins each shock's moves and effects", () => {
    const s = Object.fromEntries(LOANABLE.shocks.map((x) => [x.id, x]));
    expect(s["taxes-rise"]).toMatchObject({ moves: [{ curve: "S", move: "right" }], effects: { x: "up", y: "down" } });
    expect(s["spending-rises"]).toMatchObject({ moves: [{ curve: "S", move: "left" }], effects: { x: "down", y: "up" } });
    expect(s["investment-demand-rises"]).toMatchObject({ moves: [{ curve: "I(r)", move: "right" }], effects: { x: "same", y: "up" } });
    for (const x of LOANABLE.shocks) expect(x.rubric).toHaveLength(3);
  });

  it("checkTemplate reports a shock whose stated effects are wrong", () => {
    const broken: GraphTemplate = { ...LOANABLE, shocks: [{ ...LOANABLE.shocks[0], effects: { x: "down", y: "down" } }] };
    expect(checkTemplate(broken).join(" ")).toMatch(/taxes-rise/);
  });
});
