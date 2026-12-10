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

import { SOLOW } from "../src/study/graphlib/solow";
import { LABOR } from "../src/study/graphlib/labor";

const effectsOf = (t: GraphTemplate) => Object.fromEntries(t.shocks.map((s) => [s.id, { moves: s.moves, effects: s.effects }]));

describe("graph templates: Solow", () => {
  it("draws f(k), sf(k) and (δ+n)k with k* where saving meets break-even investment", () => {
    const g = SOLOW.spec(baseParams(SOLOW));
    expect(g.curves.map((c) => c.label)).toEqual(["f(k)", "sf(k)", "(δ+n)k"]);
    expect(g.points[0]).toMatchObject({ label: "k*", on: ["sf(k)", "(δ+n)k"] });
    expect([g.x.label, g.x.max, g.y.label, g.y.max]).toEqual(["Capital per worker (k)", 50, "Output, investment per worker", 8]);
  });
  it("k* is 25 at s = 0.3, δ = 0.04, n = 0.02", () => near(eq(SOLOW), { x: 25, y: 1.5 }));
  it("pins each shock", () => {
    expect(effectsOf(SOLOW)).toEqual({
      "saving-rises": { moves: [{ curve: "sf(k)", move: "up" }], effects: { x: "up", y: "up" } },
      "population-growth-rises": { moves: [{ curve: "(δ+n)k", move: "steeper" }], effects: { x: "down", y: "down" } },
      "depreciation-rises": { moves: [{ curve: "(δ+n)k", move: "steeper" }], effects: { x: "down", y: "down" } },
    });
    near(eq(SOLOW, "saving-rises"), { x: (0.4 / 0.06) ** 2, y: 0.06 * (0.4 / 0.06) ** 2 }, 1e-1); // crossing() reports 4 significant figures
  });
  it("passes checkTemplate", () => expect(checkTemplate(SOLOW)).toEqual([]));
});

describe("graph templates: labor market", () => {
  it("LD is the marginal product of labor, LS slopes up, E where they meet", () => {
    const g = LABOR.spec(baseParams(LABOR));
    expect(g.curves.map((c) => c.label)).toEqual(["LD", "LS"]);
    expect([g.x.label, g.y.label]).toEqual(["Labor (L)", "Real wage (W/P)"]);
    const e = eq(LABOR);
    expect(e.x).toBeCloseTo(34.2, 1);
    expect(e.y).toBeCloseTo(3.42, 2);
  });
  it("pins each shock", () => {
    expect(effectsOf(LABOR)).toEqual({
      "technology-rises": { moves: [{ curve: "LD", move: "up" }], effects: { x: "up", y: "up" } },
      "capital-rises": { moves: [{ curve: "LD", move: "up" }], effects: { x: "up", y: "up" } },
      "labor-supply-rises": { moves: [{ curve: "LS", move: "right" }], effects: { x: "up", y: "down" } },
    });
  });
  it("passes checkTemplate", () => expect(checkTemplate(LABOR)).toEqual([]));
});

import { ISLM } from "../src/study/graphlib/islm";
import { ADAS } from "../src/study/graphlib/adas";
import { ASUPPLY } from "../src/study/graphlib/asupply";

describe("graph templates: IS-LM", () => {
  it("IS meets LM at Y = 4000, r = 10", () => {
    const g = ISLM.spec(baseParams(ISLM));
    expect(g.curves.map((c) => c.label)).toEqual(["IS", "LM"]);
    expect([g.x.label, g.y.label]).toEqual(["Output (Y)", "Real interest rate (r)"]);
    near(eq(ISLM), { x: 4000, y: 10 });
  });
  it("a 200 rise in G moves E to Y = 4400, r = 12", () => near(eq(ISLM, "spending-rises"), { x: 4400, y: 12 }));
  it("pins each shock", () => {
    expect(effectsOf(ISLM)).toEqual({
      "spending-rises": { moves: [{ curve: "IS", move: "right" }], effects: { x: "up", y: "up" } },
      "taxes-rise": { moves: [{ curve: "IS", move: "left" }], effects: { x: "down", y: "down" } },
      "money-supply-rises": { moves: [{ curve: "LM", move: "right" }], effects: { x: "up", y: "down" } },
    });
    near(eq(ISLM, "taxes-rise"), { x: 3700, y: 8.5 });
    near(eq(ISLM, "money-supply-rises"), { x: 4500, y: 7.5 });
  });
  it("passes checkTemplate", () => expect(checkTemplate(ISLM)).toEqual([]));
});

describe("graph templates: AD-AS", () => {
  it("AD, LRAS and SRAS meet at Y = 5000, P = 1; the drill's point is the short-run one", () => {
    const g = ADAS.spec(baseParams(ADAS));
    expect(g.curves.map((c) => c.label)).toEqual(["AD", "LRAS", "SRAS"]);
    expect(g.points[0]).toMatchObject({ label: "E", on: ["AD", "SRAS"] });
    expect([g.x.label, g.y.label]).toEqual(["Output (Y)", "Price level (P)"]);
    near(eq(ADAS), { x: 5000, y: 1 });
  });
  it("pins each shock", () => {
    expect(effectsOf(ADAS)).toEqual({
      "money-rises": { moves: [{ curve: "AD", move: "right" }], effects: { x: "up", y: "same" } },
      "velocity-falls": { moves: [{ curve: "AD", move: "left" }], effects: { x: "down", y: "same" } },
      "supply-shock": { moves: [{ curve: "SRAS", move: "up" }], effects: { x: "down", y: "up" } },
    });
    near(eq(ADAS, "money-rises"), { x: 6250, y: 1 });
  });
  it("the AD shocks' rubric covers the long run", () => {
    for (const id of ["money-rises", "velocity-falls"]) expect(ADAS.shocks.find((s) => s.id === id)!.rubric.join(" ")).toMatch(/long run/i);
  });
  it("passes checkTemplate", () => expect(checkTemplate(ADAS)).toEqual([]));
});

describe("graph templates: upward-sloping AS", () => {
  it("AS meets AD at Y = 5000, P = 1", () => {
    const g = ASUPPLY.spec(baseParams(ASUPPLY));
    expect(g.curves.map((c) => c.label)).toEqual(["AD", "AS"]);
    near(eq(ASUPPLY), { x: 5000, y: 1 });
  });
  it("pins each shock", () => {
    expect(effectsOf(ASUPPLY)).toEqual({
      "expected-price-rises": { moves: [{ curve: "AS", move: "up" }], effects: { x: "down", y: "up" } },
      "demand-rises": { moves: [{ curve: "AD", move: "right" }], effects: { x: "up", y: "up" } },
    });
  });
  it("passes checkTemplate", () => expect(checkTemplate(ASUPPLY)).toEqual([]));
});

import { PHILLIPS } from "../src/study/graphlib/phillips";
import { DADAS, simulate } from "../src/study/graphlib/dadas";
import { TEMPLATES, templateById, templatesFor } from "../src/study/graphlib/index";

describe("graph templates: Phillips curve", () => {
  it("PC crosses LRPC at the natural rate with inflation at expected inflation", () => {
    const g = PHILLIPS.spec(baseParams(PHILLIPS));
    expect(g.curves.map((c) => c.label)).toEqual(["PC", "LRPC"]);
    expect([g.x.label, g.y.label]).toEqual(["Unemployment rate (u)", "Inflation (π)"]);
    near(eq(PHILLIPS), { x: 5, y: 2 });
  });
  it("pins each shock", () => {
    const e = effectsOf(PHILLIPS);
    expect(e["expected-inflation-rises"]).toEqual({ moves: [{ curve: "PC", move: "up" }], effects: { x: "same", y: "up" } });
    expect(e["cost-shock"]).toEqual({ moves: [{ curve: "PC", move: "up" }], effects: { x: "same", y: "up" } });
    expect(e["natural-rate-rises"]).toEqual({ moves: [{ curve: "PC", move: "right" }, { curve: "LRPC", move: "right" }], effects: { x: "up", y: "same" } });
  });
  it("passes checkTemplate", () => expect(checkTemplate(PHILLIPS)).toEqual([]));
});

describe("graph templates: dynamic AD-AS", () => {
  const P = baseParams(DADAS);
  it("a one-period demand shock of −1 takes inflation to about 1.846% and output to about 99.385", () => {
    const path = simulate(P, { eps: -1 }, 41);
    expect(path[0].pi).toBeCloseTo(1.846, 3);
    expect(path[0].Y).toBeCloseTo(99.385, 3);
    expect(Math.abs(path[40].Y - 100)).toBeLessThan(0.01);
    expect(Math.abs(path[40].pi - 2)).toBeLessThan(0.01);
  });
  it("a one-period cost shock raises inflation, cuts output, and output never overshoots", () => {
    const path = simulate(P, { v: 1 }, 30);
    expect(path[0].pi).toBeGreaterThan(2);
    expect(path[0].Y).toBeLessThan(100);
    for (const s of path) expect(s.Y).toBeLessThanOrEqual(100 + 1e-9);
  });
  it("the real interest rate follows the Taylor rule: r = ρ + θπ(π − π*) + θY(Y − Ȳ)", () => {
    const s = simulate(P, { eps: -1 }, 1)[0];
    expect(s.r).toBeCloseTo(2 + 0.5 * (s.pi - 2) + 0.5 * (s.Y - 100), 9);
  });
  it("draws DAD and DAS on inflation against output, and pins each drill shock", () => {
    const g = DADAS.spec(P);
    expect(g.curves.map((c) => c.label)).toEqual(["DAD", "DAS"]);
    expect([g.x.label, g.y.label, g.x.min, g.x.max]).toEqual(["Output (Y)", "Inflation (π)", 98, 102]);
    near(eq(DADAS), { x: 100, y: 2 });
    near(eq(DADAS, "demand-falls"), { x: 99.38, y: 1.846 }, 1e-2);
    expect(effectsOf(DADAS)).toEqual({
      "demand-falls": { moves: [{ curve: "DAD", move: "left" }], effects: { x: "down", y: "down" } },
      "cost-shock": { moves: [{ curve: "DAS", move: "up" }], effects: { x: "down", y: "up" } },
    });
    expect(DADAS.labelsUnconfirmed).toBe(true);
  });
  it("passes checkTemplate", () => expect(checkTemplate(DADAS)).toEqual([]));
});

describe("graph templates: the Macro set", () => {
  it("lists the final's graphs in exam order and finds each by id", () => {
    expect(TEMPLATES.map((t) => t.id)).toEqual(["dadas", "phillips", "asupply", "adas", "islm", "loanable", "solow", "labor"]);
    expect(templateById("solow")).toBe(SOLOW);
    expect(templateById("nope")).toBeUndefined();
    expect(TEMPLATES.filter((t) => t.labelsUnconfirmed).map((t) => t.id)).toEqual(["dadas"]);
  });
  it("belongs to a Macro class only", () => {
    expect(templatesFor({ name: "Macroeconomics" })).toHaveLength(8);
    expect(templatesFor({ name: "Intermediate Macro" })).toHaveLength(8);
    expect(templatesFor({ name: "Microeconomics" })).toEqual([]);
    expect(templatesFor({ name: "Accounting" })).toEqual([]);
  });
  it("every template passes checkTemplate", () => {
    for (const t of TEMPLATES) expect(checkTemplate(t), t.id).toEqual([]);
  });
});

describe("checkTemplate: one shock", () => {
  it("checks only the named shock when asked", () => {
    const broken: GraphTemplate = { ...LOANABLE, shocks: [LOANABLE.shocks[0], { ...LOANABLE.shocks[1], effects: { x: "up", y: "up" } }] };
    expect(checkTemplate(broken, baseParams(LOANABLE), "taxes-rise")).toEqual([]);
    expect(checkTemplate(broken, baseParams(LOANABLE), "spending-rises").join(" ")).toMatch(/spending-rises/);
  });
});
