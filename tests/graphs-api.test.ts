import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import { createApp } from "../src/server";
import { closeStudyDbs, studyDb } from "../src/study/db";
import type { Runner } from "../src/claude";
import { dragCandidates } from "../src/study/graphs";
import { templateById } from "../src/study/graphlib/index";
import { baseParams, shockSpec } from "../src/study/graphlib/types";

let server: Server, base: string, dataDir: string;
let runnerMode: "good" | "throw" | "junk" = "good";
const runner: Runner = async () => {
  if (runnerMode === "throw") throw new Error("claude failed");
  if (runnerMode === "junk") return { text: "not json at all" };
  return { text: JSON.stringify([{ n: 1, points: [
    { id: "p1", check: "ok", met: true, evidence: "saving rises" },
    { id: "p2", check: "ok", met: true, evidence: "S shifts right" },
    { id: "p3", check: "no", met: false, evidence: "" },
  ], remark: "Say what happens to r." }]) };
};
const LECTURE = "---\ntitle: Loanable funds\ncourse: ECON300\ndate: 2026-09-17\nsample: false\n---\n# Loanable funds\n\n- National saving is output minus consumption minus government spending.\n- Investment is a decreasing function of the real interest rate.\n";

beforeAll(async () => {
  const notesDir = fs.mkdtempSync(path.join(os.tmpdir(), "sd-gnotes-"));
  fs.mkdirSync(path.join(notesDir, "ECON300"));
  fs.writeFileSync(path.join(notesDir, "ECON300", "2026-09-17_loanable.md"), LECTURE);
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sd-gdata-"));
  const app = createApp({ runner, notesDir, sampleDir: path.resolve("sample-notes"), dataDir });
  await new Promise<void>((r) => (server = app.listen(0, () => r())));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(() => {
  server.close();
  closeStudyDbs();
});
const get = async (url: string) => { const r = await fetch(`${base}${url}`); return { status: r.status, body: await r.json() }; };
const post = async (url: string, body: object) => {
  const r = await fetch(`${base}${url}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
const attempts = (step: string) => (studyDb(dataDir).prepare("SELECT COUNT(*) AS n FROM graph_attempts WHERE step = ?").get(step) as { n: number }).n;

describe("graph library routes", () => {
  it("lists the Macro graphs for a Macro class and none for another class", async () => {
    const macro = await get("/api/graphs?course=ECON300");
    expect(macro.status).toBe(200);
    expect(macro.body.graphs).toHaveLength(8);
    expect(macro.body.graphs[0]).toMatchObject({ id: "dadas", labelsUnconfirmed: true, course: "ECON300" });
    expect((await get("/api/graphs?course=ECON301")).body.graphs).toEqual([]);
    const all = await get("/api/graphs?course=all");
    expect(all.body.graphs.map((g: { course: string }) => g.course)).toEqual(Array(8).fill("ECON300"));
    expect((await get("/api/graphs?course=NOPE")).status).toBe(404);
  });

  it("shows a graph page with its figure and facts, linking a fact to a note only when one matches", async () => {
    const r = await get("/api/graphs/loanable?course=ECON300");
    expect(r.status).toBe(200);
    expect(r.body.figure.curves.map((c: { label: string }) => c.label)).toEqual(["S", "I(r)"]);
    expect(r.body.shocks.map((s: { id: string }) => s.id)).toEqual(["taxes-rise", "spending-rises", "investment-demand-rises"]);
    const saving = r.body.facts.find((f: { text: string }) => f.text.startsWith("National saving"));
    expect(saving.source).toMatchObject({ title: "Loanable funds", date: "2026-09-17" });
    const solow = await get("/api/graphs/solow?course=ECON300");
    expect(solow.body.facts.every((f: { source?: unknown }) => f.source === undefined)).toBe(true);
    expect((await get("/api/graphs/loanable?course=ECON301")).status).toBe(404);
    expect((await get("/api/graphs/nope?course=ECON300")).status).toBe(404);
  });

  it("shows a shock as before and after, and dynamic AD-AS period by period", async () => {
    const r = await get("/api/graphs/loanable/shock/taxes-rise?course=ECON300");
    expect(r.body.after.curves.map((c: { label: string }) => c.label)).toContain("S′");
    expect(r.body.periods).toBeUndefined();
    // the new equilibrium, computed by the engine, so the page can mark E′
    const want = dragCandidates(shockSpec(templateById("loanable")!, "taxes-rise", baseParams(templateById("loanable")!))).correct!;
    expect(r.body.newPoint).toEqual(want);
    const d = await get("/api/graphs/dadas/shock/demand-falls?course=ECON300");
    expect(d.body.periods).toHaveLength(12);
    expect(d.body.periods[0].pi).toBeCloseTo(1.846, 3);
    expect((await get("/api/graphs/loanable/shock/nope?course=ECON300")).status).toBe(400);
  });

  it("keeps the latest 'Looks like class' answer", async () => {
    expect((await post("/api/graphs/solow/confirm", { course: "ECON300", verdict: "no", comment: "uses δk" })).status).toBe(200);
    expect((await post("/api/graphs/solow/confirm", { course: "ECON300", verdict: "yes" })).status).toBe(200);
    expect((await post("/api/graphs/solow/confirm", { course: "ECON300", verdict: "maybe" })).status).toBe(400);
    const list = await get("/api/graphs?course=ECON300");
    expect(list.body.graphs.find((g: { id: string }) => g.id === "solow").stats.confirmed).toBe("yes");
  });
});

describe("graph drill routes", () => {
  it("runs label and shift, checked by code, and records each", async () => {
    const q = (await post("/api/graphs/loanable/drill", { course: "ECON300", shockId: "taxes-rise" })).body;
    expect(q).toMatchObject({ graphId: "loanable", shockId: "taxes-rise" });
    expect(JSON.stringify(q)).not.toContain("I(r)\",\"ok"); // no answers in the question
    const placed = { "x-axis": "Saving, Investment (S, I)", "y-axis": "Real interest rate (r)", c0: "S", c1: "I(r)" };
    const lab = await post("/api/graphs/loanable/drill/label", { course: "ECON300", shockId: q.shockId, params: q.params, placed });
    expect(lab.body.correct).toBe(true);
    const target = dragCandidates(shockSpec(templateById("loanable")!, "taxes-rise", q.params)).correct!;
    const sh = await post("/api/graphs/loanable/drill/shift", { course: "ECON300", shockId: q.shockId, params: q.params, point: target });
    expect(sh.body.correct).toBe(true);
    expect(attempts("label")).toBe(1);
    expect(attempts("shift")).toBe(1);
  });

  it("refuses tampered numbers and records nothing", async () => {
    const q = (await post("/api/graphs/loanable/drill", { course: "ECON300", shockId: "taxes-rise" })).body;
    const before = attempts("label");
    const r = await post("/api/graphs/loanable/drill/label", { course: "ECON300", shockId: q.shockId, params: { ...q.params, T: 1e9 }, placed: {} });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/out of range/);
    expect((await post("/api/graphs/loanable/drill/shift", { course: "ECON300", shockId: "nope", params: q.params, point: { x: 1, y: 1 } })).status).toBe(400);
    expect(attempts("label")).toBe(before);
  });

  it("grades an explanation through the grader, counting only points with evidence", async () => {
    runnerMode = "good";
    const q = (await post("/api/graphs/loanable/drill", { course: "ECON300", shockId: "taxes-rise" })).body;
    const r = await post("/api/graphs/loanable/drill/explain", { course: "ECON300", shockId: q.shockId, params: q.params, answer: "Taxes go up so saving rises and S shifts right." });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ earned: 2, max: 3 });
    const row = studyDb(dataDir).prepare("SELECT correct, detail FROM graph_attempts WHERE step = 'explain' ORDER BY id DESC").get() as { correct: number; detail: string };
    expect(row).toEqual({ correct: 2, detail: "3" });
  });

  it("records no grade when Claude fails or replies with nothing usable", async () => {
    const q = (await post("/api/graphs/loanable/drill", { course: "ECON300", shockId: "taxes-rise" })).body;
    const before = attempts("explain");
    for (const mode of ["throw", "junk"] as const) {
      runnerMode = mode;
      const r = await post("/api/graphs/loanable/drill/explain", { course: "ECON300", shockId: q.shockId, params: q.params, answer: "Saving rises." });
      expect(r.status, mode).toBe(502);
      expect(r.body.error).toBeTypeOf("string");
    }
    runnerMode = "good";
    expect(attempts("explain")).toBe(before);
    expect((await post("/api/graphs/loanable/drill/explain", { course: "ECON300", shockId: q.shockId, params: q.params, answer: "  " })).status).toBe(400);
  });

  it("says so when AI is paused, while label and shift keep working", async () => {
    await post("/api/settings", { aiPaused: true });
    const q = (await post("/api/graphs/loanable/drill", { course: "ECON300", shockId: "taxes-rise" })).body;
    const r = await post("/api/graphs/loanable/drill/explain", { course: "ECON300", shockId: q.shockId, params: q.params, answer: "Saving rises." });
    expect(r.status).toBe(409);
    expect(r.body.error).toMatch(/paused/i);
    expect((await post("/api/graphs/loanable/drill/label", { course: "ECON300", shockId: q.shockId, params: q.params, placed: {} })).status).toBe(200);
    await post("/api/settings", { aiPaused: false });
  });
});
