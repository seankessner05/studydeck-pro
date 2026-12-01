import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parseFrontmatter } from "../notes.js";
import type { OcrResult } from "./ocr.js";
import { PdfError, extractPdf } from "./pdf.js";

/**
 * Turn a PDF into a note. The note goes to the Inbox (notes/unsorted), where the app suggests a class and you confirm,
 * like any other unfiled note. Once filed it works everywhere a lecture note does: chat with citations, flashcards,
 * quizzes, problems, mock exams, and every quote check, because the text is the PDF's own words, split by page.
 * The PDF itself is never moved or changed.
 */

export interface ImportResult {
  status: "added" | "duplicate";
  noteId: string;
  title: string;
  pages: number;
  /** Pages that are pictures (scans) and have no readable text. */
  scannedPages: number[];
  /** Pages whose text was read from a picture with OCR. */
  ocrPages?: number[];
}

const hashOf = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex").slice(0, 32);

const localDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** "Lecture_7 - IS-LM (final).pdf" → "Lecture 7 - IS-LM (final)" */
export function titleFromFile(fileName: string): string {
  return path.basename(fileName).replace(/\.(pdf|png|jpe?g)$/i, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 100) || "PDF";
}

const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "pdf";

/** A note already made from these exact bytes, anywhere in the notes folder. */
function findByHash(notesDir: string, hash: string): { id: string; title: string } | undefined {
  if (!fs.existsSync(notesDir)) return undefined;
  for (const course of fs.readdirSync(notesDir)) {
    const dir = path.join(notesDir, course);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith(".md")) continue;
      const raw = fs.readFileSync(path.join(dir, f), "utf8");
      if (!raw.includes(hash)) continue;
      const { meta } = parseFrontmatter(raw);
      if (meta.source_hash === hash) return { id: `${course}/${f}`, title: meta.title || f };
    }
  }
  return undefined;
}

/** Text from a PDF as note body: a heading per page, so a quote's section says which page it is on. */
export function renderPdfNote(o: { title: string; fileName: string; date: string; hash: string; pages: string[]; scannedPages: number[]; ocrPages?: { page: number; linesKept: number; linesSeen: number }[]; kind?: "pdf" | "image" }): string {
  const clean = (t: string) => t.replace(/[\r\n]+/g, " ").replace(/"/g, "'").trim();
  const front = [
    "---",
    `title: ${clean(o.title)}`,
    "course: unsorted",
    `date: ${o.date}`,
    "sample: false",
    `source: ${o.kind ?? "pdf"}`,
    `source_file: ${clean(path.basename(o.fileName))}`,
    `source_hash: ${o.hash}`,
    `pages: ${o.pages.length}`,
    ...(o.ocrPages?.length ? [`ocr_pages: ${o.ocrPages.map((p) => p.page).join(",")}`] : []),
    "---",
  ].join("\n");
  const body = o.pages
    .map((text, i) => {
      const n = i + 1;
      const heading = o.kind === "image" ? "## Photo" : `## Page ${n}`;
      const read = o.ocrPages?.find((p) => p.page === n);
      if (o.scannedPages.includes(n)) {
        return `${heading}\n\n_(${read ? "This page is a scan, and nothing on it was clear enough to read: handwriting usually isn't." : "This page is a picture, so its text couldn't be read."})_`;
      }
      const note = read && read.linesKept < read.linesSeen ? `\n\n_(Read from a scan: ${read.linesKept} of ${read.linesSeen} lines were clear enough to keep; handwriting is left out.)_` : read ? "\n\n_(Read from a scan.)_" : "";
      // a line that starts with # would turn into a heading; keep it as text
      return `${heading}\n\n${text.replace(/^#/gm, "\\#")}${note}`;
    })
    .join("\n\n");
  const from = o.kind === "image" ? "a photo" : `${o.pages.length} page${o.pages.length === 1 ? "" : "s"}`;
  return `${front}\n\n# ${o.title}\n\n> From ${clean(path.basename(o.fileName))} (${from})\n\n${body}\n`;
}

const IMAGE_EXT = /\.(png|jpe?g)$/i;
export const SOURCE_EXT = /\.(pdf|png|jpe?g)$/i;
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

type FileKind = "pdf" | "image" | "heic" | "unknown";
function kindOf(b: Uint8Array): FileKind {
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return "pdf";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image"; // PNG
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image"; // JPEG
  const brand = Buffer.from(b.subarray(4, 12)).toString("latin1");
  if (/^ftyp(heic|heix|mif1|hevc)/.test(brand)) return "heic";
  return "unknown";
}

/**
 * Add a PDF or a photo (PNG or JPEG) as an Inbox note. `read` is the OCR reader for pictures; without it, scanned
 * pages and photos can't be read.
 */
export async function importFile(o: { bytes: Uint8Array; fileName: string; notesDir: string; now?: Date; read?: (img: Buffer) => Promise<OcrResult> }): Promise<ImportResult> {
  const kind = kindOf(o.bytes);
  if (kind === "heic") throw new PdfError("iPhone HEIC photos can't be read yet. On the iPhone, share the photo as a JPEG (or set Camera > Formats to Most Compatible) and add that.");
  if (kind === "unknown") throw new PdfError(IMAGE_EXT.test(o.fileName) ? "That image couldn't be read. Use a PNG or JPEG." : "That file isn't a PDF, PNG or JPEG.");
  const hash = hashOf(o.bytes);
  const known = findByHash(o.notesDir, hash);
  if (known) return { status: "duplicate", noteId: known.id, title: known.title, pages: 0, scannedPages: [] };

  let pages: string[], scannedPages: number[], ocrPages: { page: number; linesKept: number; linesSeen: number }[], pdfTitle: string | undefined;
  if (kind === "pdf") {
    const pdf = await extractPdf(o.bytes, o.read);
    ({ pages, scannedPages, ocrPages } = pdf);
    pdfTitle = pdf.title;
    if (scannedPages.length === pages.length) {
      throw new PdfError(ocrPages.length
        ? "That PDF is a scan, and nothing on it was clear enough to read. Printed pages read well; handwriting usually doesn't."
        : "That PDF is a scan (pictures of pages), so it has no text to read. A PDF exported from Word, PowerPoint or a website works; a phone scan doesn't yet.");
    }
  } else {
    if (o.bytes.byteLength > MAX_IMAGE_BYTES) throw new PdfError(`That photo is over ${MAX_IMAGE_BYTES / 1024 / 1024} MB.`);
    if (!o.read) throw new PdfError("Photos can't be read right now.");
    const r = await o.read(Buffer.from(o.bytes));
    if (r.text.replace(/\s/g, "").length < 3) throw new PdfError("Nothing in that photo was clear enough to read. Printed text reads well; handwriting usually doesn't.");
    pages = [r.text];
    scannedPages = [];
    ocrPages = [{ page: 1, linesKept: r.linesKept, linesSeen: r.linesSeen }];
  }
  const title = pdfTitle ?? titleFromFile(o.fileName);
  const date = localDate(o.now ?? new Date());
  const dir = path.join(o.notesDir, "unsorted");
  fs.mkdirSync(dir, { recursive: true });
  let file = `${date}_${slug(title)}.md`;
  for (let k = 2; fs.existsSync(path.join(dir, file)); k++) file = `${date}_${slug(title)}-${k}.md`;
  const tmp = path.join(dir, `.${file}.tmp`);
  fs.writeFileSync(tmp, renderPdfNote({ title, fileName: o.fileName, date, hash, pages, scannedPages, ocrPages, kind: kind === "pdf" ? "pdf" : "image" }), "utf8");
  fs.renameSync(tmp, path.join(dir, file));
  return { status: "added", noteId: `unsorted/${file}`, title, pages: pages.length, scannedPages, ocrPages: ocrPages.map((p) => p.page) };
}

/** The PDF-only entry point the app used before photos (kept for callers and tests). */
export const importPdf = (o: { bytes: Uint8Array; fileName: string; notesDir: string; now?: Date; read?: (img: Buffer) => Promise<OcrResult> }) => importFile(o);
