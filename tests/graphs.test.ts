import { describe, expect, it } from "vitest";
import { GraphError, axisFor, buildFigure, crossing, curveMove, equilibriumShift, parseGraph, shownNumbers } from "../src/study/graphs.js";

const adas = {
  x: { label: "Output (Y)", max: 200 },
  y: { label: "Price level (P)", max: 10 },
  curves: [
    { label: "AD", y: "8 - 0.03*x" },
    { label: "SRAS", y: "2 + 0.02*x" },
    { label: "LRAS", x: "120" },
  ],
  points: [{ label: "E1", on: ["AD", "SRAS"] }],
  values: true,
};

describe("parseGraph", () => {
  it("accepts a good spec and computes where curves cross", () => {
    const g = parseGraph(adas);
    expect(g.curves.map((c) => [c.label, c.of])).toEqual([["AD", "y"], ["SRAS", "y"], ["LRAS", "x"]]);
    expect(crossing(g.curves[0], g.curves[1], g)).toEqual({ x: 120, y: 4.4 });
    expect(crossing(g.curves[0], g.curves[2], g)).toEqual({ x: 120, y: 4.4 });
    expect(shownNumbers(g)).toEqual(["120", "4.4"]);
  });

  it("refuses specs that can't be drawn honestly", () => {
    const bad = (over: object, msg: RegExp) => expect(() => parseGraph({ ...adas, ...over })).toThrow(msg);
    bad({ x: { label: "Y" } }, /max above its min/);
    bad({ curves: [] }, /1 to 6 curves/);
    bad({ curves: [{ label: "AD", y: "8 - 0.03*x" }, { label: "AD", y: "1" }] }, /repeated/);
    bad({ curves: [{ label: "AD", y: "8 - 0.03*z" }] }, /unknown name/);
    bad({ curves: [{ label: "AD", y: "process.exit()" }] }, /AD/);
    bad({ curves: [{ label: "AD", y: "50 + x" }], points: [] }, /mostly off the graph/);
    bad({ points: [{ label: "E1", on: ["AD", "MS"] }] }, /two of the graph's curves/);
    // parallel lines never cross; a parabola meets a line twice
    bad({ curves: [{ label: "A", y: "2 + 0.01*x" }, { label: "B", y: "4 + 0.01*x" }], points: [{ label: "E", on: ["A", "B"] }] }, /don't cross/);
    bad({ curves: [{ label: "A", y: "0.001*(x-100)^2 + 2" }, { label: "B", y: "5" }], points: [{ label: "E", on: ["A", "B"] }] }, /more than once/);
    expect(() => parseGraph(null)).toThrow(GraphError);
    // typographic maths is read as plain arithmetic
    const typo = parseGraph({ ...adas, curves: [{ label: "AD", y: "y = 8 − 0.03×x" }, { label: "SRAS", y: "2 + 0.02·x" }], points: [{ label: "E1", on: ["AD", "SRAS"] }] });
    expect(typo.curves.map((c) => c.expr)).toEqual(["8 - 0.03*x", "2 + 0.02*x"]);
  });

  it("ignores a crossing on the edge of the axes when one real crossing is inside (the Solow diagram)", () => {
    const solow = parseGraph({ x: { label: "k", max: 120 }, y: { label: "i", max: 12 }, curves: [{ label: "sf(k)", y: "0.9*x^0.5" }, { label: "(n+d)k", y: "0.1*x" }], points: [{ label: "SS", on: ["sf(k)", "(n+d)k"] }], values: true });
    expect(buildFigure(solow).points).toEqual([{ label: "SS", x: 81, y: 8.1 }]);
    // labels economists use: a 45° line, a starred equilibrium
    expect(() => parseGraph({ ...adas, curves: [...adas.curves, { label: "45°", y: "x / 20" }], points: [] })).not.toThrow();
    expect(() => parseGraph({ ...adas, curves: [...adas.curves, { label: "(δ+n+g)k", y: "x / 25" }, { label: "Δπ", y: "3" }], points: [] })).not.toThrow();
    expect(() => parseGraph({ ...adas, curves: [{ label: "<b>x</b>", y: "3" }], points: [] })).toThrow(/label/);
  });
});

describe("buildFigure", () => {
  it("samples curves inside the axes and describes the graph in words", () => {
    const f = buildFigure(parseGraph(adas));
    expect(f.curves).toHaveLength(3);
    for (const c of f.curves) for (const seg of c.segments) for (const [x, y] of seg) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(200);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(10);
    }
    expect(f.points).toEqual([{ label: "E1", x: 120, y: 4.4 }]);
    expect(f.description).toContain("AD: downward-sloping, from (0, 8) to (200, 2)");
    expect(f.description).toContain("LRAS: vertical at Output (Y) = 120");
    expect(f.description).toContain("E1 where AD meets SRAS, at Output (Y) = 120, Price level (P) = 4.4");
  });

  it("without values, says where points are relative to each other, not their numbers", () => {
    const g = parseGraph({ ...adas, curves: [...adas.curves, { label: "AD2", y: "9 - 0.03*x" }], points: [{ label: "E1", on: ["AD", "SRAS"] }, { label: "E2", on: ["AD2", "SRAS"] }], values: false });
    const f = buildFigure(g);
    expect(f.description).toContain("E2 where AD2 meets SRAS, right of and above E1");
    expect(f.description).not.toContain("4.4");
    expect(shownNumbers(g)).toEqual([]);
  });

  it("draws the moved curves only when asked", () => {
    const g = parseGraph({ ...adas, curves: [{ label: "AD", y: "8 - 0.03*x", after: "9 - 0.03*x" }, adas.curves[1]] });
    expect(buildFigure(g).curves.map((c) => c.label)).toEqual(["AD", "SRAS"]);
    const both = buildFigure(g, { showAfter: true });
    expect(both.curves.map((c) => [c.label, c.dashed])).toEqual([["AD", false], ["SRAS", false], ["AD′", true]]);
  });
});

describe("what a change does, worked out by the app", () => {
  it("knows a downward-sloping curve moving up has also moved right, and where equilibrium goes", () => {
    const g = parseGraph({ ...adas, curves: [{ label: "AD", y: "8 - 0.03*x", after: "9 - 0.03*x" }, adas.curves[1]] });
    expect([...curveMove(g.curves[0], g)].sort()).toEqual(["right", "up"]);
    expect([...curveMove(g.curves[1], g)]).toEqual(["none"]);
    const eq = equilibriumShift(g)!;
    expect(eq).toMatchObject({ x: "up", y: "up", before: { x: 120, y: 4.4 }, after: { x: 140, y: 4.8 } });
  });

  it("an upward-sloping curve moving up has moved left; a vertical line moves right; slopes change", () => {
    const g = parseGraph({
      x: { label: "Real money balances (M/P)", max: 100 }, y: { label: "Interest rate (r)", max: 20 },
      curves: [{ label: "SRAS", y: "2 + 0.1*x", after: "4 + 0.1*x" }, { label: "MS", x: "50", after: "60" }, { label: "L", y: "15 - 0.1*x", after: "15 - 0.2*x" }],
      points: [{ label: "E", on: ["L", "MS"] }], values: false,
    });
    expect([...curveMove(g.curves[0], g)].sort()).toEqual(["left", "up"]);
    expect([...curveMove(g.curves[1], g)]).toEqual(["right"]);
    expect(curveMove(g.curves[2], g).has("steeper")).toBe(true);
    expect(equilibriumShift(g)).toMatchObject({ x: "up", y: "down" });
  });

  it("matches a variable name to an axis loosely, and only when there is one match", () => {
    const g = parseGraph(adas);
    expect(axisFor("output", g)).toBe("x");
    expect(axisFor("Y", g)).toBe("x");
    expect(axisFor("price level", g)).toBe("y");
    expect(axisFor("interest rate", g)).toBeUndefined();
  });
});

describe("graphs on generated questions and problems", async () => {
  const path = await import("node:path");
  const fs = await import("node:fs");
  const os = await import("node:os");
  const { loadNotes } = await import("../src/notes");
  const { validateQuestions, buildSolverPrompts } = await import("../src/study/quizgen");
  const { validateProblems, buildProblemSolverPrompts } = await import("../src/study/problemgen");
  const { studyDb, closeStudyDbs } = await import("../src/study/db");
  const { addGeneratedQuestions, getQuestion } = await import("../src/study/questions");
  const fiscal = loadNotes("all", path.resolve("sample-notes")).find((n) => n.file.includes("fiscal-multipliers"))!;
  const quote = "With MPC = 0.8 the multiplier is 1 / (1 − 0.8) = 5.";
  const shifted = { ...adas, curves: [adas.curves[0], adas.curves[1], { label: "AD2", y: "9 - 0.03*x", dashed: true }], points: [{ label: "E1", on: ["AD", "SRAS"] }, { label: "E2", on: ["AD2", "SRAS"] }] };
  const q = (over: object) => ({
    kind: "single", stem: "Government spending rises, moving demand from curve AD to curve AD2 on the graph. Where is the new short-run equilibrium?",
    options: ["At point E2", "At point E1", "Where AD2 meets LRAS", "Where AD meets LRAS"], answer: ["A"],
    explanation: "Output rises from 120 to 140 as the economy moves along SRAS to point E2.", quote, graph: shifted, ...over,
  });

  it("a question may name its own graph's labels and use the values marked on it", () => {
    const r = validateQuestions([q({})], fiscal, [], 5, () => 0.999);
    expect(r.rejected).toEqual([]);
    expect(r.accepted[0].graph?.curves.map((c) => c.label)).toEqual(["AD", "SRAS", "AD2"]);
  });

  it("without the graph, the same question points at something unseen; with a broken graph it is rejected", () => {
    const noGraph = validateQuestions([q({ graph: undefined, stem: "Demand moves from AD to AD2. Where is the new equilibrium, point E or point F?" })], fiscal, [], 5);
    expect(noGraph.rejected[0].reason).toBe("not_self_contained");
    const broken = validateQuestions([q({ graph: { ...shifted, points: [{ label: "E1", on: ["AD", "AD2"] }] } })], fiscal, [], 5);
    expect(broken.rejected[0]).toMatchObject({ reason: "bad_graph", detail: "AD and AD2 don't cross on the graph" });
  });

  it("numbers in the answer must be marked on the graph or in the stem", () => {
    const hidden = validateQuestions([q({ graph: { ...shifted, values: false } })], fiscal, [], 5);
    expect(hidden.rejected[0]).toMatchObject({ reason: "number_not_in_note" });
  });

  it("the no-notes solver reads the graph in words", () => {
    const { accepted } = validateQuestions([q({})], fiscal, [], 5, () => 0.999);
    const { prompt } = buildSolverPrompts(fiscal, accepted);
    expect(prompt).toContain("[Graph: horizontal axis Output (Y)");
    expect(prompt).toContain("E2 where AD2 meets SRAS, at Output (Y) = 140");
  });

  it("a practice problem can take its givens from values marked on the graph", () => {
    const p = { stem: "The graph shows an economy's AD and SRAS curves. If prices rise by 10% from the equilibrium price level, what is the new price level?", givens: [{ name: "p0", value: 4.4, label: "equilibrium price level" }, { name: "g", value: 10, label: "percent rise" }], steps: [{ name: "p1", label: "new price level", expr: "p0 * (1 + g/100)", explain: "Raise by 10%." }], unit: "", quote, graph: adas };
    const ok = validateProblems([p], fiscal, [], 3);
    expect(ok.rejected).toEqual([]);
    expect(ok.accepted[0].answer).toBeCloseTo(4.84);
    expect(buildProblemSolverPrompts(fiscal, ok.accepted).prompt).toContain("Price level (P) = 4.4");
    const hidden = validateProblems([{ ...p, graph: { ...adas, values: false } }], fiscal, [], 3);
    expect(hidden.rejected[0].reason).toBe("given_not_in_stem");
  });

  it("is saved with the question and comes back as a drawn figure", () => {
    const db = studyDb(fs.mkdtempSync(path.join(os.tmpdir(), "sd-graph-")));
    const { accepted } = validateQuestions([q({})], fiscal, [], 5, () => 0.999);
    addGeneratedQuestions(db, { id: fiscal.id, course: fiscal.course }, "v1", accepted);
    const id = (db.prepare("SELECT id FROM questions").get() as { id: string }).id;
    const row = getQuestion(db, id)!;
    expect(row.figure?.points.map((p) => p.label)).toEqual(["E1", "E2"]);
    expect(row.figure?.description).toContain("AD2 (dashed)");
    closeStudyDbs();
  });
});

describe("drag the new equilibrium", async () => {
  const { DRAG_TOLERANCE, dragCandidates, dragProblem, judgeDrag } = await import("../src/study/graphs.js");
  // AD shifts right (up by 1): equilibrium moves from (120, 4.4) to (140, 4.8)
  const g = parseGraph({ ...adas, curves: [{ label: "AD", y: "8 - 0.03*x", after: "9 - 0.03*x" }, adas.curves[1]] });

  it("knows the right point and the usual wrong ones, all from the equations", () => {
    const c = dragCandidates(g);
    expect(c.correct).toEqual({ x: 140, y: 4.8 });
    expect(c.stay).toEqual({ x: 120, y: 4.4 });
    expect(c.reversed).toEqual({ x: 100, y: 4 }); // AD moved down by 1 instead
    // SRAS moved right by AD's horizontal shift (33.33) instead of AD moving
    expect(c["wrong-curve"]!.x).toBeCloseTo(133.3, 0);
    expect(c["wrong-curve"]!.y).toBeLessThan(4.4);
  });

  it("grades a dot near the right point, and explains each usual mistake", () => {
    const right = judgeDrag(g, { x: 141, y: 4.85 });
    expect(right).toMatchObject({ correct: true, matched: "correct", target: { x: 140, y: 4.8 } });
    expect(right.message).toContain("Output rises and Price level rises");
    expect(judgeDrag(g, { x: 120, y: 4.4 })).toMatchObject({ correct: false, matched: "stay" });
    expect(judgeDrag(g, { x: 100.5, y: 4.0 }).matched).toBe("reversed");
    const c = dragCandidates(g);
    expect(judgeDrag(g, c["wrong-curve"]!).message).toContain("if SRAS had moved instead");
  });

  it("says when the dot is on only one curve, or neither", () => {
    expect(judgeDrag(g, { x: 60, y: 9 - 0.03 * 60 }).message).toMatch(/on AD′ but not on SRAS/);
    expect(judgeDrag(g, { x: 180, y: 9.5 }).message).toMatch(/neither curve/);
  });

  it("refuses a drag question whose answer is too close to the start, or that has nothing moving", () => {
    expect(dragProblem(g)).toBeUndefined();
    const tiny = parseGraph({ ...adas, curves: [{ label: "AD", y: "8 - 0.03*x", after: "8.05 - 0.03*x" }, adas.curves[1]] });
    expect(dragProblem(tiny)).toMatch(/too close/);
    expect(dragProblem(parseGraph(adas))).toMatch(/neither curve/);
    expect(DRAG_TOLERANCE).toBeGreaterThan(0.02);
  });

  it("works for a vertical curve that moves (money supply) on another kind of graph", () => {
    const mm = parseGraph({ x: { label: "Real money (M/P)", max: 100 }, y: { label: "Interest rate (r)", max: 20 }, curves: [{ label: "MS", x: "50", after: "60" }, { label: "MD", y: "15 - 0.1*x" }], points: [{ label: "E", on: ["MS", "MD"] }] });
    expect(dragCandidates(mm).correct).toEqual({ x: 60, y: 9 });
    expect(judgeDrag(mm, { x: 60, y: 9 }).message).toContain("Interest rate falls");
    expect(judgeDrag(mm, { x: 40, y: 11 }).matched).toBe("reversed");
  });
});

describe("drag questions end to end", async () => {
  const path = await import("node:path");
  const fs = await import("node:fs");
  const os = await import("node:os");
  const { loadNotes } = await import("../src/notes");
  const { validateQuestions, buildSolverPrompts, compareWithKey } = await import("../src/study/quizgen");
  const { studyDb, closeStudyDbs } = await import("../src/study/db");
  const { addGeneratedQuestions, answerQuestion, getQuestion, startQuiz } = await import("../src/study/questions");
  const { auditQuestion } = await import("../src/study/standalone");
  const fiscal = loadNotes("all", path.resolve("sample-notes")).find((n) => n.file.includes("fiscal-multipliers"))!;
  const drag = {
    kind: "drag",
    stem: "Households become more confident about their jobs and spend more at every price level. Drag the dot from point E1 to the new short-run equilibrium.",
    graph: { ...adas, curves: [{ label: "AD", y: "8 - 0.03*x", after: "9 - 0.03*x" }, adas.curves[1]], values: false },
    explanation: "More spending at every price level shifts AD right, so output rises to 140 and the price level rises to 4.8 along SRAS.",
    quote: "With MPC = 0.8 the multiplier is 1 / (1 − 0.8) = 5.",
  };

  it("accepts a fair drag question: no options, the app's own point may appear in the explanation", () => {
    const r = validateQuestions([drag], fiscal, [], 5);
    expect(r.rejected).toEqual([]);
    expect(r.accepted[0]).toMatchObject({ kind: "drag", options: [], answer: [] });
  });

  it("rejects a drag question with no moving curve, and a second one for the same lecture", () => {
    expect(validateQuestions([{ ...drag, graph: { ...adas, values: false } }], fiscal, [], 5).rejected[0]).toMatchObject({ reason: "bad_graph" });
    const two = validateQuestions([drag, { ...drag, stem: "Firms expect higher sales and order more machines at every price level. Drag the dot to the new short-run equilibrium." }], fiscal, [], 5);
    expect(two.accepted).toHaveLength(1);
    expect(two.rejected[0]).toMatchObject({ reason: "too_many_graphs" });
  });

  it("the no-notes solver must give the same directions the equations do", () => {
    const { accepted } = validateQuestions([drag], fiscal, [], 5);
    expect(buildSolverPrompts(fiscal, accepted).prompt).toContain("where does the equilibrium go?");
    expect(compareWithKey(accepted, [{ n: 1, answer: { x: "up", y: "up" } }])).toEqual(["ok"]);
    expect(compareWithKey(accepted, [{ n: 1, answer: { x: "up", y: "down" } }])).toEqual(["key_disagrees"]);
    expect(compareWithKey(accepted, [{ n: 1, answer: "B" }])).toEqual(["not_checked"]);
  });

  it("is graded by the app when answered, shows the move afterwards, and never sends the moved curve before", () => {
    const db = studyDb(fs.mkdtempSync(path.join(os.tmpdir(), "sd-drag-")));
    const { accepted } = validateQuestions([drag], fiscal, [], 5);
    addGeneratedQuestions(db, { id: fiscal.id, course: fiscal.course }, "v1", accepted);
    const run = startQuiz(db, { course: fiscal.course, length: 5 });
    const pub = run.questions[0] as any;
    expect(pub.kind).toBe("drag");
    expect(JSON.stringify(pub)).not.toContain("9 - 0.03");
    expect(pub.figure.curves.map((c: any) => c.label)).toEqual(["AD", "SRAS"]);
    const wrong = answerQuestion(db, { runId: run.runId, questionId: pub.id, picked: { x: 120, y: 4.4 } });
    expect(wrong).toMatchObject({ correct: false, drag: { matched: "stay", target: { x: 140, y: 4.8 } } });
    expect(wrong.drag!.answerFigure!.curves.map((c) => c.label)).toContain("AD′");
    const right = answerQuestion(db, { runId: run.runId, questionId: pub.id, picked: { x: 139, y: 4.78 } });
    expect(right).toMatchObject({ correct: true, attempt: 2 });
    expect(() => answerQuestion(db, { runId: run.runId, questionId: pub.id, picked: [0] })).toThrow(/Drag the dot/);
    closeStudyDbs();
  });

  it("'Check my questions' lets a question name its own graph's labels", () => {
    const q = { kind: "single", stem: "Where is point E after the shift?", options: ["a", "b"], answer: [0], explanation: "x", quote: null };
    expect(auditQuestion(q, undefined)).toMatch(/point E/);
    expect(auditQuestion({ ...q, shownLabels: ["E", "AD"] }, undefined)).toBeUndefined();
  });
});
