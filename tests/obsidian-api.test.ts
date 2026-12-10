import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import { createApp } from "../src/server";
import { closeStudyDbs } from "../src/study/db";
import type { Runner } from "../src/claude";

let server: Server, base: string, dataDir: string, vault: string;
const runner: Runner = async () => ({ text: "ok" });
const LECTURE = "---\ntitle: Golden rule\ncourse: ECON300\ndate: 2026-10-13\nsample: false\nsource: granola\ngranola_id: g-1\n---\n# Golden rule\n\n- Consumption per worker is highest at the golden rule.\n";

beforeAll(async () => {
  const notesDir = fs.mkdtempSync(path.join(os.tmpdir(), "sd-obnotes-"));
  fs.mkdirSync(path.join(notesDir, "ECON300"));
  fs.writeFileSync(path.join(notesDir, "ECON300", "2026-10-13_golden-rule.md"), LECTURE);
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sd-obdata-"));
  vault = fs.mkdtempSync(path.join(os.tmpdir(), "sd-obvault-"));
  fs.mkdirSync(path.join(vault, ".obsidian"));
  const app = createApp({ runner, notesDir, sampleDir: path.resolve("sample-notes"), dataDir });
  await new Promise<void>((r) => (server = app.listen(0, () => r())));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(() => {
  server.close();
  closeStudyDbs();
});
const post = (url: string, body: object) => fetch(`${base}${url}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

describe("connecting Obsidian", () => {
  it("is off until a vault is set", async () => {
    expect(await (await fetch(`${base}/api/obsidian`)).json()).toMatchObject({ on: false });
    expect((await post("/api/obsidian/copy", {})).status).toBe(409);
  });

  it("refuses a folder that isn't a vault, and a StudyDeck folder outside it", async () => {
    expect((await post("/api/obsidian", { vault: dataDir, folder: "StudyDeck" })).status).toBe(400);
    expect((await post("/api/obsidian", { vault, folder: "../elsewhere" })).status).toBe(400);
  });

  it("copies recorded lectures as soon as it is connected, and reports what it did", async () => {
    const r = await (await post("/api/obsidian", { vault, folder: "School/StudyDeck" })).json();
    expect(r).toMatchObject({ on: true, last: { added: 1, total: 1 } });
    expect(fs.existsSync(path.join(vault, "School", "StudyDeck", "ECON 300 — Macroeconomics", "2026-10-13 Golden rule.md"))).toBe(true);
    const status = await (await fetch(`${base}/api/obsidian`)).json();
    expect(status).toMatchObject({ on: true, vaultName: path.basename(vault), folder: "School/StudyDeck", found: true, last: { total: 1 } });
    // running again adds nothing new
    expect((await (await post("/api/obsidian/copy", {})).json()).last).toMatchObject({ added: 0, total: 1 });
  });

  it("never copies the sample notes in demo mode", async () => {
    await post("/api/settings", { demo: true });
    expect((await (await post("/api/obsidian/copy", {})).json()).last).toBeNull();
    await post("/api/settings", { demo: false });
  });
});
