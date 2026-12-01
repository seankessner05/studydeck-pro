import { afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { encodePng, ocr, toGray } from "../src/sources/ocr";
import { importFile } from "../src/sources/import";
import { extractPdf } from "../src/sources/pdf";
import { loadNotes } from "../src/notes";
import { makePdf, makeScanPdf } from "./helpers/makepdf";

// A picture of printed text, drawn by a browser (tests/fixtures/printed.*): what a scanned handout page looks like.
const meta = JSON.parse(fs.readFileSync(path.resolve("tests/fixtures/printed.json"), "utf8"));
const printed = { gray: new Uint8Array(zlib.gunzipSync(fs.readFileSync(path.resolve("tests/fixtures/printed.gray.gz")))), width: meta.width, height: meta.height };
const blank = { gray: new Uint8Array(800 * 600).fill(255), width: 800, height: 600 };
const read = (img: Buffer) => ocr.read(img);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "sd-ocr-"));
afterAll(() => ocr.stop());

describe("pictures as PNG", () => {
  it("encodes grayscale pixels as a valid PNG, and turns PDF image kinds into grayscale", () => {
    const png = encodePng({ gray: new Uint8Array([0, 128, 255, 64]), width: 2, height: 2 });
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(toGray({ width: 2, height: 1, kind: 2, data: new Uint8Array([255, 255, 255, 0, 0, 0]) }).gray).toEqual(new Uint8Array([255, 0]));
    // 1 bit per pixel, rows padded to a byte: 0b10100000 = white, black, white
    expect(toGray({ width: 3, height: 1, kind: 1, data: new Uint8Array([0b10100000]) }).gray).toEqual(new Uint8Array([255, 0, 255]));
  });
});

describe("reading scans offline", () => {
  it("reads printed text from a picture, keeping only lines it is sure of", async () => {
    const r = await ocr.read(encodePng(printed));
    expect(r.linesKept).toBeGreaterThanOrEqual(3);
    expect(r.text).toMatch(/25 units of capital/);
    expect(r.text).toMatch(/real wage of 4/);
  }, 60_000);

  it("reads a scanned PDF page and says which pages came from a scan", async () => {
    const pdf = await extractPdf(makeScanPdf([printed, blank]), read);
    expect(pdf.ocrPages.map((p) => p.page)).toEqual([1, 2]);
    expect(pdf.pages[0]).toMatch(/optimal/);
    expect(pdf.scannedPages).toEqual([2]); // the blank page has nothing to read
    // without a reader, a scan stays unread, as before
    expect((await extractPdf(makeScanPdf([printed]))).scannedPages).toEqual([1]);
  }, 60_000);

  it("imports a scanned PDF and a photo as Inbox notes, labelled as read from a scan", async () => {
    const dir = tmp();
    const a = await importFile({ bytes: makeScanPdf([printed]), fileName: "exam scan.pdf", notesDir: dir, read });
    expect(a).toMatchObject({ status: "added", ocrPages: [1] });
    const b = await importFile({ bytes: new Uint8Array(encodePng(printed)), fileName: "handout photo.png", notesDir: dir, read });
    expect(b).toMatchObject({ status: "added", title: "handout photo", pages: 1 });
    const notes = loadNotes("unsorted", dir, ["unsorted"]);
    const photo = notes.find((n) => n.id === b.noteId)!;
    expect(photo.body).toContain("## Photo");
    expect(photo.body).toMatch(/25 units of capital/);
    expect(fs.readFileSync(path.join(dir, a.noteId), "utf8")).toContain("ocr_pages: 1");
  }, 60_000);

  it("refuses what it can't read, with a reason", async () => {
    const dir = tmp();
    await expect(importFile({ bytes: makeScanPdf([blank]), fileName: "scribbles.pdf", notesDir: dir, read })).rejects.toThrow(/nothing on it was clear enough/);
    await expect(importFile({ bytes: new Uint8Array(encodePng(blank)), fileName: "white.png", notesDir: dir, read })).rejects.toThrow(/Nothing in that photo/);
    const heic = new Uint8Array(Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic", "latin1"), Buffer.alloc(16)]));
    await expect(importFile({ bytes: heic, fileName: "IMG_0001.HEIC", notesDir: dir, read })).rejects.toThrow(/HEIC/);
    await expect(importFile({ bytes: new TextEncoder().encode("hello"), fileName: "notes.txt", notesDir: dir, read })).rejects.toThrow(/isn't a PDF, PNG or JPEG/);
    // a text PDF never needs the reader
    expect((await importFile({ bytes: makePdf(["Plain text that a PDF really contains."]), fileName: "t.pdf", notesDir: dir })).status).toBe("added");
  }, 60_000);
});
