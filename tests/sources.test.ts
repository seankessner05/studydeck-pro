import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadNotes } from "../src/notes";
import { PdfError, extractPdf, pageText } from "../src/sources/pdf";
import { importPdf, titleFromFile } from "../src/sources/import";
import { makePdf } from "./helpers/makepdf";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "sd-src-"));

describe("reading a PDF", () => {
  it("reads each page's text and spots pages with no text", async () => {
    const r = await extractPdf(makePdf(["The IS curve slopes downward because a lower rate raises investment.", "", "LM shows money market equilibrium where real money supply equals demand."]));
    expect(r.pages).toHaveLength(3);
    expect(r.pages[0]).toContain("The IS curve slopes downward");
    expect(r.scannedPages).toEqual([2]);
  });

  it("keeps a real title from the PDF, ignores junk ones", async () => {
    expect((await extractPdf(makePdf(["Some text that is long enough to count."], "Chapter 13 IS-LM"))).title).toBe("Chapter 13 IS-LM");
    expect((await extractPdf(makePdf(["Some text that is long enough to count."], "Microsoft Word - ch13.docx"))).title).toBeUndefined();
  });

  it("refuses files that aren't PDFs or can't be read", async () => {
    await expect(extractPdf(new TextEncoder().encode("hello, not a pdf"))).rejects.toThrow(PdfError);
    await expect(extractPdf(new TextEncoder().encode("%PDF-1.4 garbage"))).rejects.toThrow(/couldn't be read/);
  });

  it("mends hyphenated line breaks and tidies spacing", () => {
    expect(pageText([{ str: "eco-", hasEOL: true }, { str: "nomics  is   fun", hasEOL: false }])).toBe("economics is fun");
  });
});

describe("importing a PDF as an Inbox note", () => {
  const pdf = makePdf(["Chapter 13: The IS curve\nA rise in government purchases shifts IS to the right.", "The LM curve slopes upward."], "Chapter 13 IS-LM");

  it("writes a note to the Inbox, split by page, that loads like any other note", async () => {
    const dir = tmp();
    const r = await importPdf({ bytes: pdf, fileName: "ch13.pdf", notesDir: dir, now: new Date(2026, 10, 15) });
    expect(r).toMatchObject({ status: "added", title: "Chapter 13 IS-LM", pages: 2, scannedPages: [] });
    const [note] = loadNotes("unsorted", dir, ["unsorted"]);
    expect(note.id).toBe(r.noteId);
    expect(note.date).toBe("2026-11-15");
    expect(note.body).toContain("## Page 1");
    expect(note.body).toContain("A rise in government purchases shifts IS to the right.");
    expect(note.body).toContain("## Page 2\n\nThe LM curve slopes upward.");
  });

  it("never imports the same file twice", async () => {
    const dir = tmp();
    const a = await importPdf({ bytes: pdf, fileName: "ch13.pdf", notesDir: dir });
    const b = await importPdf({ bytes: pdf, fileName: "copy of ch13.pdf", notesDir: dir });
    expect(b).toMatchObject({ status: "duplicate", noteId: a.noteId });
    expect(fs.readdirSync(path.join(dir, "unsorted")).filter((f) => f.endsWith(".md"))).toHaveLength(1);
  });

  it("refuses a PDF that is all scans, and marks single scanned pages", async () => {
    const dir = tmp();
    await expect(importPdf({ bytes: makePdf(["", ""]), fileName: "scan.pdf", notesDir: dir })).rejects.toThrow(/scan/);
    const r = await importPdf({ bytes: makePdf(["Real text on the first page of the handout.", ""]), fileName: "mixed.pdf", notesDir: dir });
    expect(r.scannedPages).toEqual([2]);
    expect(fs.readFileSync(path.join(dir, r.noteId), "utf8")).toContain("This page is a picture");
  });

  it("names a note from the file when the PDF has no title, and never lets text become a heading", async () => {
    const dir = tmp();
    const r = await importPdf({ bytes: makePdf(["# not a heading\nPlain text after it."]), fileName: "Lecture_7 - IS-LM.pdf", notesDir: dir });
    expect(r.title).toBe("Lecture 7 - IS-LM");
    expect(titleFromFile("a/b/My_File.PDF")).toBe("My File");
    expect(fs.readFileSync(path.join(dir, r.noteId), "utf8")).toContain("\\# not a heading");
  });
});

describe("the watched folder", async () => {
  const { watchFolder } = await import("../src/sources/watch");

  it("imports PDFs already there and new ones, skips files still being copied, and never repeats one", async () => {
    const folder = tmp();
    const notes = tmp();
    fs.writeFileSync(path.join(folder, "ch12.pdf"), makePdf(["Business cycles and the AD-AS model in the short run."]));
    fs.writeFileSync(path.join(folder, "notes.txt"), "not a pdf");
    let clock = Date.now() + 60_000;
    const w = watchFolder({ folder, notesDir: notes, intervalMs: 3_600_000, settleMs: 1_000, now: () => clock });
    await w.scan();
    expect(w.events().map((e) => e.result?.title)).toEqual(["ch12"]);

    // a file whose last change was a moment ago (still copying) waits for a later look
    fs.mkdirSync(path.join(folder, "week 11"));
    fs.writeFileSync(path.join(folder, "week 11", "is-lm.pdf"), makePdf(["The IS-LM model combines the goods and money markets."]));
    clock = Date.now();
    const pending = w.scan();
    clock = Date.now() + 60_000; // by the second round it has settled
    await pending;
    expect(w.events().map((e) => e.result?.title)).toEqual(["is-lm", "ch12"]);

    await w.scan();
    expect(w.events()).toHaveLength(2);
    expect(fs.readdirSync(path.join(notes, "unsorted")).filter((f) => f.endsWith(".md"))).toHaveLength(2);
    // the PDFs themselves are left exactly where they were
    expect(fs.existsSync(path.join(folder, "ch12.pdf"))).toBe(true);
    w.stop();
  });

  it("reports a broken PDF once, not every minute", async () => {
    const folder = tmp();
    fs.writeFileSync(path.join(folder, "broken.pdf"), "%PDF-1.4 nothing useful");
    const w = watchFolder({ folder, notesDir: tmp(), intervalMs: 3_600_000, settleMs: 0, now: () => Date.now() + 60_000 });
    await w.scan();
    await w.scan();
    expect(w.events()).toHaveLength(1);
    expect(w.events()[0].error).toMatch(/couldn't be read/);
    w.stop();
  });
});

describe("adding a PDF in the app", async () => {
  const http = await import("node:http");
  const { createApp } = await import("../src/server");
  const { closeStudyDbs } = await import("../src/study/db");
  const notesDir = tmp();
  const app = createApp({ runner: async () => ({ text: "", costUsd: 0 }), notesDir, sampleDir: path.resolve("sample-notes"), dataDir: tmp() });
  const server = await new Promise<import("node:http").Server>((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  const port = (server.address() as any).port;
  const post = (body: unknown, headers: Record<string, string> = {}) => new Promise<{ status: number; data: any }>((resolve, reject) => {
    const text = JSON.stringify(body);
    const req = http.request({ host: "127.0.0.1", port, method: "POST", path: "/api/sources/pdf", headers: { host: `localhost:${port}`, "content-type": "application/json", "content-length": String(Buffer.byteLength(text)), ...headers } }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, data: JSON.parse(out || "{}") }));
    });
    req.on("error", reject);
    req.end(text);
  });
  const data = Buffer.from(makePdf(["Chapter 14 covers monetary policy in the IS-LM model.", "Second page."])).toString("base64");

  it("adds an uploaded PDF to the Inbox, once", async () => {
    const r = await post({ name: "ch14.pdf", data });
    expect(r).toMatchObject({ status: 200, data: { status: "added", title: "ch14", pages: 2 } });
    expect((await post({ name: "ch14 again.pdf", data })).data.status).toBe("duplicate");
    expect(loadNotes("unsorted", notesDir, ["unsorted"])).toHaveLength(1);
  });

  it("refuses files that aren't PDFs, and uploads from another website", async () => {
    expect(await post({ name: "x.pdf", data: Buffer.from("hello").toString("base64") })).toMatchObject({ status: 400, data: { error: "That file isn't a PDF, PNG or JPEG." } });
    expect((await post({ name: "x.pdf" })).status).toBe(400);
    expect((await post({ name: "ch14.pdf", data }, { origin: "https://evil.example", "sec-fetch-site": "cross-site" })).status).toBe(403);
    server.close();
    closeStudyDbs();
  });
});
