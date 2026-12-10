import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { exportToVault, vaultClassFolder } from "../src/obsidian";
import type { Note } from "../src/notes";
import type { Course } from "../src/courses";

const courses = [
  { id: "ECON301", name: "Microeconomics", profile: "general" },
  { id: "ECON300", name: "Macroeconomics", profile: "general" },
  { id: "unsorted", name: "Unsorted", profile: "general" }, // the Inbox is in the class list too, but is not a class
] as Course[];

const note = (o: Partial<Note> & { course: string; date: string; title: string }): Note => ({
  id: `${o.course}/${o.file ?? `${o.date}_x.md`}`, file: `${o.date}_x.md`, sample: false, body: `# ${o.title}\n\nLecture text for ${o.title}.`, granolaId: "g-" + o.title, ...o,
});

function vault() {
  const v = fs.mkdtempSync(path.join(os.tmpdir(), "sd-vault-"));
  fs.mkdirSync(path.join(v, "HWS", "Fall 2026", "ECON 301 — Micro Retake", "Transcripts"), { recursive: true });
  fs.mkdirSync(path.join(v, "Raw Inbox", "Granola Transcripts"), { recursive: true });
  return v;
}
const FOLDER = "HWS/Fall 2026/StudyDeck";
const read = (v: string, ...p: string[]) => fs.readFileSync(path.join(v, ...p), "utf8");

describe("sending recorded class notes to Obsidian", () => {
  it("writes each recorded lecture once, into a folder per class, named by date and title", () => {
    const v = vault();
    const r = exportToVault({ vault: v, folder: FOLDER, courses, notes: [note({ course: "ECON300", date: "2026-10-13", title: "Golden rule" })] });
    expect(r.added).toEqual(["HWS/Fall 2026/StudyDeck/ECON 300 — Macroeconomics/2026-10-13 Golden rule.md"]);
    const text = read(v, FOLDER, "ECON 300 — Macroeconomics", "2026-10-13 Golden rule.md");
    expect(text).toMatch(/^---\ntitle: Golden rule\nclass: ECON 300 — Macroeconomics\ndate: 2026-10-13\nsource: StudyDeck \(Granola recording\)\nstudydeck_id: ECON300\/2026-10-13_x\.md\ntags: \[studydeck, lecture\]\n---\n/);
    expect(text).toContain("Lecture text for Golden rule.");
  });

  it("reuses the vault's own name for a class it already has", () => {
    expect(vaultClassFolder(vault(), courses[0])).toBe("ECON 301 — Micro Retake");
  });

  it("skips a lecture the vault already has, in that class's folder or in the Granola inbox", () => {
    const v = vault();
    fs.writeFileSync(path.join(v, "HWS", "Fall 2026", "ECON 301 — Micro Retake", "Transcripts", "Micro - Consumer Choice - Transcript (Sep 15, 2026).md"), "mine");
    fs.writeFileSync(path.join(v, "Raw Inbox", "Granola Transcripts", "2026-10-20-Business-cycles-and-recessions.md"), "mine");
    const r = exportToVault({ vault: v, folder: FOLDER, courses, notes: [
      note({ course: "ECON301", date: "2026-09-15", title: "Micro 9/15/2026" }),
      note({ course: "ECON300", date: "2026-10-20", title: "Business cycles and recessions" }),
      note({ course: "ECON300", date: "2026-10-20", title: "Fiscal multipliers" }),
    ] });
    expect(r.added).toEqual(["HWS/Fall 2026/StudyDeck/ECON 300 — Macroeconomics/2026-10-20 Fiscal multipliers.md"]);
    expect(r.skipped.map((s) => s.why)).toEqual(["already in the vault", "already in the vault"]);
  });

  it("never overwrites a note it wrote before, even one you edited", () => {
    const v = vault();
    const n = note({ course: "ECON300", date: "2026-10-13", title: "Golden rule" });
    exportToVault({ vault: v, folder: FOLDER, courses, notes: [n] });
    const p = path.join(v, FOLDER, "ECON 300 — Macroeconomics", "2026-10-13 Golden rule.md");
    fs.writeFileSync(p, "my own edits");
    const r = exportToVault({ vault: v, folder: FOLDER, courses, notes: [{ ...n, body: "changed" }] });
    expect(r.added).toEqual([]);
    expect(fs.readFileSync(p, "utf8")).toBe("my own edits");
  });

  it("copies one of a duplicated recording, and leaves out PDFs, samples and the Inbox", () => {
    const v = vault();
    const a = note({ course: "ECON301", date: "2026-09-17", title: "Demand curves", file: "2026-09-17_demand.md", granolaUpdatedAt: "t1" });
    const b = note({ course: "ECON301", date: "2026-09-17", title: "Demand curves", file: "2026-09-17_demand-not_6a.md", granolaUpdatedAt: "t1", body: "# Demand curves\n\nLonger text with more of the lecture in it." });
    const r = exportToVault({ vault: v, folder: FOLDER, courses, notes: [a, b,
      note({ course: "ECON301", date: "2026-09-18", title: "Slides", granolaId: undefined }),
      note({ course: "ECON301", date: "2026-09-19", title: "Sample", sample: true }),
      note({ course: "unsorted", date: "2026-09-20", title: "Loose" }),
    ] });
    expect(r.added).toEqual(["HWS/Fall 2026/StudyDeck/ECON 301 — Micro Retake/2026-09-17 Demand curves.md"]);
    expect(read(v, FOLDER, "ECON 301 — Micro Retake", "2026-09-17 Demand curves.md")).toContain("Longer text");
  });

  it("makes titles safe as file names and refuses a folder outside the vault", () => {
    const v = vault();
    const r = exportToVault({ vault: v, folder: FOLDER, courses, notes: [note({ course: "ECON300", date: "2026-11-01", title: "IS/LM: shifts? <part 2>" })] });
    expect(r.added).toEqual(["HWS/Fall 2026/StudyDeck/ECON 300 — Macroeconomics/2026-11-01 IS-LM - shifts - part 2.md"]);
    expect(() => exportToVault({ vault: v, folder: "../outside", courses, notes: [] })).toThrow(/inside the vault/);
  });
});
