import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadNotes, noteSnippet } from "../src/notes";
import { MAX_NOTE_CHARS, groupBySize, importFile, importText, splitIntoParts } from "../src/sources/import";
import { PdfError } from "../src/sources/pdf";
import { SOURCE_KINDS, isReferenceKind, isSourceKind } from "../src/sources/kinds";
import { makePdf } from "./helpers/makepdf";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "sd-lib-"));
const IDS = ["ECON300", "ECON301", "unsorted"];
const sentence = "Marginal cost is the derivative of the cost function with respect to output.";

describe("source kinds", () => {
  it("knows the kinds, and that only a syllabus and a past exam are reference material", () => {
    expect(SOURCE_KINDS).toEqual(["textbook", "slides", "syllabus", "past-exam", "other"]);
    expect(isSourceKind("textbook")).toBe(true);
    expect(isSourceKind("lecture")).toBe(false);
    expect(isSourceKind(undefined)).toBe(false);
    expect(SOURCE_KINDS.filter((k) => isReferenceKind(k))).toEqual(["syllabus", "past-exam"]);
    expect(isReferenceKind(undefined)).toBe(false);
  });
});

describe("pasting text", () => {
  it("files pasted text under a class, tagged with its kind, in parts a citation can point to", () => {
    const dir = tmp();
    const r = importText({ text: `${sentence}\n\n${sentence} Again.`, title: "Chapter 4: Costs", notesDir: dir, sourceKind: "textbook", course: "ECON301" });
    expect(r).toMatchObject({ status: "added", title: "Chapter 4: Costs", pages: 1 });
    expect(r.noteId).toMatch(/^ECON301\/.*chapter-4-costs\.md$/);
    const [n] = loadNotes("ECON301", dir, IDS);
    expect(n).toMatchObject({ kind: "textbook", source: "text", course: "ECON301", title: "Chapter 4: Costs" });
    expect(n.body).toContain("## Text");
    expect(n.body).toContain(sentence);
    expect(noteSnippet(n.body)).toMatch(/^Pasted text \(1 part\)/); // the "> " quote marker isn't shown in the Library row
  });

  it("goes to the Inbox when no class is given, and the kind is optional", () => {
    const dir = tmp();
    const r = importText({ text: sentence + " " + sentence, notesDir: dir });
    expect(r.noteId.startsWith("unsorted/")).toBe(true);
    expect(loadNotes("unsorted", dir, IDS)[0]).toMatchObject({ title: "Pasted text", kind: undefined });
  });

  it("numbers the parts of a long text and keeps '#' lines from becoming headings", () => {
    const dir = tmp();
    const para = `# not a heading ${sentence.repeat(20)}`; // ~1.5k chars
    const r = importText({ text: [para, para, para, para].join("\n\n"), notesDir: dir, course: "ECON300" });
    expect(r.pages).toBeGreaterThan(1);
    const body = loadNotes("ECON300", dir, IDS)[0].body;
    expect(body).toContain("## Part 1");
    expect(body).toContain("## Part 2");
    expect(body).toContain("\\# not a heading");
    expect(body.match(/^# /gm)).toHaveLength(1); // only the note's own title line
  });

  it("adds the same text once", () => {
    const dir = tmp();
    const text = sentence + " " + sentence;
    expect(importText({ text, notesDir: dir, course: "ECON300" }).status).toBe("added");
    expect(importText({ text: text + "  \r\n", title: "Another name", notesDir: dir })).toMatchObject({ status: "duplicate", title: "Pasted text" });
    expect(loadNotes("all", dir, IDS)).toHaveLength(1);
  });

  it("refuses empty or oversized text with a plain message", () => {
    expect(() => importText({ text: "  hi  ", notesDir: tmp() })).toThrow(PdfError);
    expect(() => importText({ text: "x ".repeat(250_000), notesDir: tmp() })).toThrow(/the most is 400k/);
  });
});

describe("long sources are split into notes chat can actually use", () => {
  it("cuts text into parts at paragraph breaks, and an enormous paragraph at a space", () => {
    expect(splitIntoParts("one\n\ntwo\n\n\nthree")).toEqual(["one\n\ntwo\n\nthree"]);
    const big = splitIntoParts("word ".repeat(2000));
    expect(big.length).toBeGreaterThan(2);
    expect(big.every((p) => p.length <= 2600 && !p.startsWith("rd"))).toBe(true);
  });

  it("groups items by size, giving an item that alone is too big a group of its own", () => {
    expect(groupBySize(["aaa", "bbb", "ccc"], 6)).toEqual([[0, 2], [2, 3]]);
    expect(groupBySize(["aaaaaaaa", "b"], 4)).toEqual([[0, 1], [1, 2]]);
    expect(groupBySize([], 4)).toEqual([]);
  });

  it("splits a long text into several notes, each under the limit, with part numbers that keep counting", () => {
    const dir = tmp();
    const text = Array.from({ length: 60 }, (_, i) => `Paragraph ${i + 1}. ${sentence.repeat(10)}`).join("\n\n");
    const r = importText({ text, title: "Big chapter", notesDir: dir, sourceKind: "textbook", course: "ECON301" });
    expect(r.noteIds!.length).toBeGreaterThan(1);
    const notes = loadNotes("ECON301", dir, IDS);
    expect(notes).toHaveLength(r.noteIds!.length);
    for (const n of notes) {
      expect(n.body.length).toBeLessThanOrEqual(MAX_NOTE_CHARS + 2000);
      expect(n.kind).toBe("textbook");
    }
    expect(notes.map((n) => n.title).sort()[0]).toBe(`Big chapter (part 1 of ${notes.length})`);
    const lastBody = notes.find((n) => n.title.includes(`part ${notes.length} of`))!.body;
    expect(lastBody).toMatch(new RegExp(`## Part ${r.pages}\\b`)); // absolute numbering, not restarting at 1
  });

  it("splits a long PDF by page, keeping each page's real number, and re-adding it is a duplicate", async () => {
    const dir = tmp();
    const pages = Array.from({ length: 30 }, (_, i) => `Page ${i + 1} text. ${"Supply and demand set the price.\n".repeat(60)}`); // one short line per row: text running off the page is not read
    const bytes = makePdf(pages);
    const r = await importFile({ bytes, fileName: "textbook.pdf", notesDir: dir, sourceKind: "textbook", course: "ECON300" });
    expect(r.pages).toBe(30);
    expect(r.noteIds!.length).toBeGreaterThan(1);
    const notes = loadNotes("ECON300", dir, IDS);
    expect(notes.map((n) => n.body).join("\n")).toContain("## Page 30");
    const second = notes.find((n) => n.title.includes("part 2 of"))!;
    expect(second.body).not.toContain("## Page 1\n");
    expect(second.body).toMatch(/## Page (1[0-9]|2[0-9])\n/);
    expect((await importFile({ bytes, fileName: "again.pdf", notesDir: dir })).status).toBe("duplicate");
    expect(loadNotes("all", dir, IDS)).toHaveLength(notes.length);
  });

  it("a short PDF stays one note, filed under the chosen class with its kind", async () => {
    const dir = tmp();
    const r = await importFile({ bytes: makePdf(["The final exam covers chapters 1 to 6 and is on December 15."]), fileName: "syllabus.pdf", notesDir: dir, sourceKind: "syllabus", course: "ECON301" });
    expect(r.noteIds).toHaveLength(1);
    expect(loadNotes("ECON301", dir, IDS)[0]).toMatchObject({ kind: "syllabus", source: "pdf", course: "ECON301" });
  });
});

describe("the Library in the app", async () => {
  const http = await import("node:http");
  const { createApp } = await import("../src/server");
  const { closeStudyDbs } = await import("../src/study/db");
  const notesDir = tmp();
  const dataDir = tmp();
  fs.mkdirSync(path.join(notesDir, "ECON301"), { recursive: true });
  fs.writeFileSync(path.join(notesDir, "ECON301", "2026-10-08_costs.md"), `---\ntitle: Theory of costs\ncourse: ECON301\ndate: 2026-10-08\nsample: false\n---\n\n# Theory of costs\n\n## Marginal cost\n\n- ${sentence}\n`);
  const app = createApp({ runner: async () => ({ text: "", costUsd: 0 }), notesDir, sampleDir: path.resolve("sample-notes"), dataDir });
  const server = await new Promise<import("node:http").Server>((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  const port = (server.address() as any).port;
  const call = (method: string, url: string, body?: unknown) => new Promise<{ status: number; data: any }>((resolve, reject) => {
    const text = body === undefined ? "" : JSON.stringify(body);
    const req = http.request({ host: "127.0.0.1", port, method, path: url, headers: { host: `localhost:${port}`, "content-type": "application/json", "content-length": String(Buffer.byteLength(text)) } }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, data: JSON.parse(out || "{}") }));
    });
    req.on("error", reject);
    req.end(text);
  });

  it("adds pasted text under a class with a kind, and the notes list says what each note is", async () => {
    const r = await call("POST", "/api/sources/text", { title: "Ch 4 Costs", text: sentence + " " + sentence, kind: "textbook", course: "ECON301" });
    expect(r).toMatchObject({ status: 200, data: { status: "added", title: "Ch 4 Costs" } });
    const list = (await call("GET", "/api/notes?course=ECON301")).data as any[];
    expect(list.find((n) => n.title === "Ch 4 Costs")).toMatchObject({ kind: "textbook", source: "text", course: "ECON301" });
    expect(list.find((n) => n.title === "Theory of costs")).toMatchObject({ kind: null });
  });

  it("refuses an unknown kind, an unknown class, and empty text", async () => {
    const t = sentence + " " + sentence;
    expect(await call("POST", "/api/sources/text", { text: t, kind: "novel" })).toMatchObject({ status: 400, data: { error: "Unknown kind of source." } });
    expect(await call("POST", "/api/sources/text", { text: t, course: "NOPE101" })).toMatchObject({ status: 400, data: { error: "Unknown class." } });
    expect((await call("POST", "/api/sources/text", { text: "hi" })).status).toBe(400);
    expect((await call("POST", "/api/sources/text", {})).status).toBe(400);
  });

  it("files an uploaded PDF straight under a class with its kind", async () => {
    const data = Buffer.from(makePdf(["The midterm covers chapters 1 to 5. Office hours are Tuesday."])).toString("base64");
    const r = await call("POST", "/api/sources/pdf", { name: "Syllabus.pdf", data, kind: "syllabus", course: "ECON301" });
    expect(r).toMatchObject({ status: 200, data: { status: "added", title: "Syllabus" } });
    expect(r.data.noteId.startsWith("ECON301/")).toBe(true);
    expect((await call("POST", "/api/sources/pdf", { name: "x.pdf", data, kind: "bogus" })).status).toBe(400);
  });

  it("keeps a syllabus and a past exam out of the lectures to study from, but not a textbook", async () => {
    await call("POST", "/api/sources/text", { title: "Midterm 2024", text: "Question 1. " + sentence + " Explain why. " + sentence, kind: "past-exam", course: "ECON301" });
    for (const kind of ["cards", "quiz", "problems"]) {
      const base = kind === "cards" ? "/api/study/generate" : kind === "quiz" ? "/api/study/quiz/generate" : "/api/study/problems/generate";
      const r = await call("GET", `${base}/plan?course=ECON301`);
      expect(r.status).toBe(200);
      const titles = r.data.lectures.map((l: any) => l.title);
      expect(titles).toContain("Theory of costs");
      expect(titles).toContain("Ch 4 Costs");
      expect(titles).not.toContain("Syllabus");
      expect(titles).not.toContain("Midterm 2024");
    }
    const all = (await call("GET", "/api/notes?course=ECON301")).data as any[];
    expect(all.map((n) => n.title)).toEqual(expect.arrayContaining(["Syllabus", "Midterm 2024"])); // still in the Library, still searchable
    server.close();
    closeStudyDbs();
  });
});
