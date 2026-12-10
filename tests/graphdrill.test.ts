import { describe, expect, it } from "vitest";
import { DrillError, checkLabels, explainInput, judgeShift, newDrill, validParams } from "../src/study/graphdrill";
import { TEMPLATES, templateById } from "../src/study/graphlib/index";
import { baseParams, checkTemplate, shockSpec } from "../src/study/graphlib/types";
import { dragCandidates } from "../src/study/graphs";

/** A repeatable stand-in for Math.random. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const LOAN = templateById("loanable")!;

describe("graph drill: a new question", () => {
  it("is the same for the same seed", () => {
    expect(newDrill("loanable", seeded(7))).toEqual(newDrill("loanable", seeded(7)));
  });

  it("keeps every number in range and the graph sound, for every template", { timeout: 60_000 }, () => {
    for (const t of TEMPLATES) {
      for (let i = 0; i < 3; i++) {
        const q = newDrill(t.id, seeded(100 * i + t.id.length));
        for (const s of t.params) {
          expect(q.params[s.name], `${t.id}.${s.name}`).toBeGreaterThanOrEqual(s.min);
          expect(q.params[s.name], `${t.id}.${s.name}`).toBeLessThanOrEqual(s.max);
        }
        expect(checkTemplate(t, q.params, q.shockId), t.id).toEqual([]);
        expect(t.shocks.map((s) => s.id)).toContain(q.shockId);
      }
    }
  });

  it("hides every label the student has to place, in the figure and its description", () => {
    const q = newDrill("loanable", seeded(3), "taxes-rise");
    expect(q.figure.curves.every((c) => c.label === "")).toBe(true);
    expect(q.figure.x.label).toBe("");
    expect(q.figure.y.label).toBe("");
    expect(q.figure.description).not.toMatch(/I\(r\)|Saving|interest/);
    expect(q.slots.map((s) => s.kind)).toEqual(["x-axis", "y-axis", "curve", "curve"]);
    expect(JSON.stringify(q.slots)).not.toMatch(/I\(r\)|"S"/);
  });

  it("offers every right label plus three from other graphs", () => {
    const q = newDrill("loanable", seeded(3), "taxes-rise");
    for (const l of ["Saving, Investment (S, I)", "Real interest rate (r)", "S", "I(r)"]) expect(q.options).toContain(l);
    expect(q.options).toHaveLength(7);
  });

  it("uses the scenario of the shock it picked", () => {
    const q = newDrill("loanable", seeded(3), "spending-rises");
    expect(q.scenario).toBe(LOAN.shocks.find((s) => s.id === "spending-rises")!.scenario);
  });

  it("refuses an unknown graph or shock", () => {
    expect(() => newDrill("nope")).toThrow(DrillError);
    expect(() => newDrill("loanable", Math.random, "nope")).toThrow(DrillError);
  });
});

describe("graph drill: checking answers", () => {
  const q = newDrill("loanable", seeded(11), "taxes-rise");
  const right = { "x-axis": "Saving, Investment (S, I)", "y-axis": "Real interest rate (r)", c0: "S", c1: "I(r)" };

  it("passes right label placements and names the wrong slot otherwise", () => {
    expect(checkLabels(q, right).correct).toBe(true);
    const r = checkLabels(q, { ...right, c0: "I(r)", c1: "S" });
    expect(r.correct).toBe(false);
    expect(r.slots.filter((s) => !s.ok).map((s) => s.id)).toEqual(["c0", "c1"]);
    expect(checkLabels(q, { ...right, c1: "  I(r) " }).correct).toBe(true);
    expect(checkLabels(q, {}).correct).toBe(false);
  });

  it("judges the shift with the engine: right at the new point, 'stay' at the old one", () => {
    const c = dragCandidates(shockSpec(LOAN, "taxes-rise", q.params));
    expect(judgeShift(q, c.correct!).correct).toBe(true);
    const stay = judgeShift(q, c.stay!);
    expect(stay.correct).toBe(false);
    expect(stay.matched).toBe("stay");
    expect(stay.after.curves.some((x) => x.label === "S′")).toBe(true);
  });

  it("validates numbers sent back: in range, all present, numeric", () => {
    expect(validParams(LOAN, baseParams(LOAN))).toEqual(baseParams(LOAN));
    expect(() => validParams(LOAN, { ...baseParams(LOAN), T: 1e9 })).toThrow(DrillError);
    const { T: _t, ...missing } = baseParams(LOAN);
    expect(() => validParams(LOAN, missing)).toThrow(DrillError);
    expect(() => validParams(LOAN, { ...baseParams(LOAN), T: "1000; drop" })).toThrow(DrillError);
    expect(() => validParams(LOAN, null)).toThrow(DrillError);
  });

  it("sets up the explanation for the grader with the shock's three rubric points", () => {
    const g = explainInput(q, "Saving rises so S shifts right and r falls.");
    expect(g.n).toBe(1);
    expect(g.rubric.map((r) => r.id)).toEqual(["p1", "p2", "p3"]);
    expect(g.rubric.map((r) => r.text)).toEqual(LOAN.shocks[0].rubric);
    expect(g.prompt).toContain(LOAN.shocks[0].scenario);
    expect(g.answer).toBe("Saving rises so S shifts right and r falls.");
  });
});

describe("graph drill: scenarios", () => {
  it("never quote a starting value, since the numbers change each question", () => {
    for (const t of TEMPLATES) for (const s of t.shocks) expect(s.scenario, `${t.id}/${s.id}`).not.toMatch(/\bfrom \d/);
  });
});
