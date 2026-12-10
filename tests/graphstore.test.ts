import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDb } from "../src/library/db";
import { MIGRATIONS } from "../src/library/migrations";
import { graphStats, nextGraphFor, recordAttempt, setConfirm } from "../src/study/graphstore";
import { TEMPLATES } from "../src/study/graphlib/index";

const db = () => openDb(path.join(fs.mkdtempSync(path.join(os.tmpdir(), "sd-graph-")), "study.db"));

describe("graph storage", () => {
  it("migration 15 adds the attempts and confirmations tables", () => {
    expect(MIGRATIONS.at(-1)).toMatchObject({ version: 15 });
    const names = (db().prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((r) => r.name);
    expect(names).toEqual(expect.arrayContaining(["graph_attempts", "graph_confirms"]));
  });

  it("upgrades a version 14 database to 15 without touching what's there", () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "sd-graph-")), "study.db");
    const old = openDb(file, MIGRATIONS.slice(0, 14));
    old.prepare("INSERT INTO mistakes (kind, ref_id, course, first_missed, due_at, interval_days) VALUES ('question', 'q1', 'ECON300', 1, 1, 1)").run();
    old.close();
    const d = openDb(file);
    const names = (d.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((r) => r.name);
    expect(names).toEqual(expect.arrayContaining(["graph_attempts", "graph_confirms"]));
    expect((d.prepare("SELECT COUNT(*) AS n FROM mistakes").get() as { n: number }).n).toBe(1);
    expect(fs.existsSync(`${file}.bak-v14`)).toBe(true);
  });

  it("counts label and shift tries per graph, and keeps the latest confirmation", () => {
    const d = db();
    recordAttempt(d, { course: "ECON300", graphId: "solow", shockId: "saving-rises", step: "label", correct: 1 });
    recordAttempt(d, { course: "ECON300", graphId: "solow", shockId: "saving-rises", step: "shift", correct: 0 });
    recordAttempt(d, { course: "ECON300", graphId: "solow", shockId: "saving-rises", step: "explain", correct: 2, detail: "3" });
    recordAttempt(d, { course: "ECON301", graphId: "solow", shockId: "saving-rises", step: "shift", correct: 1 });
    setConfirm(d, "ECON300", "solow", "no", "my prof uses δk");
    setConfirm(d, "ECON300", "solow", "yes");
    const s = graphStats(d, "ECON300").get("solow")!;
    expect(s).toMatchObject({ tries: 2, right: 1, confirmed: "yes" });
    expect(s.last).toBeTypeOf("number");
    expect(graphStats(d, "ECON300").get("islm")).toBeUndefined();
  });

  it("suggests graphs never drilled first, in exam order, then the weakest", () => {
    const d = db();
    expect(nextGraphFor(d, "ECON300", TEMPLATES)?.id).toBe("dadas");
    for (const t of TEMPLATES) recordAttempt(d, { course: "ECON300", graphId: t.id, shockId: t.shocks[0].id, step: "shift", correct: 1 });
    recordAttempt(d, { course: "ECON300", graphId: "islm", shockId: "taxes-rise", step: "shift", correct: 0 });
    recordAttempt(d, { course: "ECON300", graphId: "islm", shockId: "taxes-rise", step: "label", correct: 0 });
    expect(nextGraphFor(d, "ECON300", TEMPLATES)?.id).toBe("islm");
    expect(nextGraphFor(d, "ECON300", [])).toBeUndefined();
  });
});
