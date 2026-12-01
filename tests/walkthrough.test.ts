import { describe, expect, it } from "vitest";
import type { Note } from "../src/notes";
import { parseGraph } from "../src/study/graphs";
import { WalkError, buildWalkPrompts, stepFigure, validateWalkthrough, walkFrames, walkLabels } from "../src/study/walkthrough";

const note = {
  id: "ECON300/ad.md", course: "ECON300", file: "ad.md", date: "2026-11-01", title: "AD-AS", sample: false,
  body: "# AD-AS\n## Shifts\n- Higher consumer confidence shifts aggregate demand to the right\n- In the short run the economy moves along the upward-sloping SRAS curve\n- Output and the price level both rise in the short run",
} as Note;
const g = parseGraph({
  x: { label: "Output (Y)", max: 200 }, y: { label: "Price level (P)", max: 10 },
  curves: [{ label: "AD", y: "8 - 0.03*x", after: "9 - 0.03*x" }, { label: "SRAS", y: "2 + 0.02*x" }],
  points: [{ label: "E1", on: ["AD", "SRAS"] }],
});
const good = [
  { say: "Start where AD meets SRAS at point E1.", show: ["AD", "SRAS"], points: ["E1"], quote: "In the short run the economy moves along the upward-sloping SRAS curve" },
  { say: "Confidence rises, so AD shifts right to AD′.", show: ["AD", "AD′", "SRAS"], points: ["E1"], quote: "Higher consumer confidence shifts aggregate demand to the right" },
  { say: "The economy slides up SRAS to E1′: output rises to 140 and the price level to 4.8.", show: ["AD", "AD′", "SRAS"], points: ["E1", "E1′"], quote: "Output and the price level both rise in the short run" },
];

describe("graph walkthroughs", () => {
  it("offers only the graph's own curves and points, plus the moved ones", () => {
    expect(walkLabels(g)).toEqual({ curves: ["AD", "AD′", "SRAS"], points: ["E1", "E1′"] });
    const { system, prompt } = buildWalkPrompts({ stem: "Confidence rises.", explanation: "AD shifts right.", graph: g }, note);
    expect(system).toContain("AD′ is AD after the change");
    expect(prompt).toContain("THE GRAPH (starting position)");
  });

  it("keeps steps that pass every check, and may name the app's own new equilibrium", () => {
    const r = validateWalkthrough(good, g, note, "Confidence rises. AD shifts right.");
    expect(r.dropped).toEqual([]);
    expect(r.steps).toHaveLength(3);
  });

  it("drops steps with unknown labels, a point without its curves, a made-up number or a quote not in the note", () => {
    const r = validateWalkthrough([
      ...good,
      { say: "Now look at LRAS.", show: ["LRAS"], points: [], quote: "Higher consumer confidence shifts aggregate demand to the right" },
      { say: "Here is the new point.", show: ["AD", "SRAS"], points: ["E1′"], quote: "Higher consumer confidence shifts aggregate demand to the right" },
      { say: "Output rises by 37 units.", show: ["AD", "AD′", "SRAS"], points: [], quote: "Higher consumer confidence shifts aggregate demand to the right" },
      { say: "Demand moves right.", show: ["AD", "AD′", "SRAS"], points: [], quote: "demand always shifts when confidence changes" },
    ], g, note, "Confidence rises.");
    expect(r.steps).toHaveLength(3);
    expect(r.dropped.map((d) => d.why)).toEqual([
      "unknown curve (LRAS)",
      "point E1′ shown without its curves",
      "number not in the note, question or graph (37)",
      "quote isn't word for word in the note",
    ]);
  });

  it("refuses a walkthrough that is too short or never shows the change", () => {
    expect(() => validateWalkthrough([good[0]], g, note, "")).toThrow(WalkError);
    expect(() => validateWalkthrough([good[0], { ...good[0], say: "Still at E1, nothing happens yet." }], g, note, "")).toThrow(/never showed the change/);
  });

  it("draws each step from the equations, and slides a moved curve into place", () => {
    const frames = walkFrames(g, validateWalkthrough(good, g, note, "").steps);
    expect(frames[0].figure.curves.map((c) => c.label)).toEqual(["AD", "SRAS"]);
    expect(frames[0].frames).toEqual([]);
    expect(frames[1].frames.length).toBe(5);
    // part way, AD′ sits between AD and where it ends up
    const mid = frames[1].frames[2].curves.find((c) => c.label === "AD′")!.segments[0][0];
    expect(mid[1]).toBeGreaterThan(8);
    expect(mid[1]).toBeLessThan(9);
    expect(frames[2].figure.points).toEqual([{ label: "E1", x: 120, y: 4.4 }, { label: "E1′", x: 140, y: 4.8 }]);
    expect(stepFigure(g, { show: ["AD"], points: ["E1"] }).points).toEqual([]); // E1 needs SRAS too
  });
});
