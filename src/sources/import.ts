import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parseFrontmatter } from "../notes.js";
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
}

const hashOf = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex").slice(0, 32);

const localDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** "Lecture_7 - IS-LM (final).pdf" → "Lecture 7 - IS-LM (final)" */
export function titleFromFile(fileName: string): string {
  return path.basename(fileName).replace(/\.pdf$/i, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 100) || "PDF";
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
export function renderPdfNote(o: { title: string; fileName: string; date: string; hash: string; pages: string[]; scannedPages: number[] }): string {
  const clean = (t: string) => t.replace(/[\r\n]+/g, " ").replace(/"/g, "'").trim();
  const front = [
    "---",
    `title: ${clean(o.title)}`,
    "course: unsorted",
    `date: ${o.date}`,
    "sample: false",
    "source: pdf",
    `source_file: ${clean(path.basename(o.fileName))}`,
    `source_hash: ${o.hash}`,
    `pages: ${o.pages.length}`,
    "---",
  ].join("\n");
  const body = o.pages
    .map((text, i) => {
      const n = i + 1;
      if (o.scannedPages.includes(n)) return `## Page ${n}\n\n_(This page is a picture, so its text couldn't be read.)_`;
      // a line that starts with # would turn into a heading; keep it as text
      return `## Page ${n}\n\n${text.replace(/^#/gm, "\\#")}`;
    })
    .join("\n\n");
  return `${front}\n\n# ${o.title}\n\n> From ${clean(path.basename(o.fileName))} (${o.pages.length} page${o.pages.length === 1 ? "" : "s"})\n\n${body}\n`;
}

export async function importPdf(o: { bytes: Uint8Array; fileName: string; notesDir: string; now?: Date }): Promise<ImportResult> {
  const hash = hashOf(o.bytes);
  const known = findByHash(o.notesDir, hash);
  if (known) return { status: "duplicate", noteId: known.id, title: known.title, pages: 0, scannedPages: [] };

  const pdf = await extractPdf(o.bytes);
  if (pdf.scannedPages.length === pdf.pages.length) {
    throw new PdfError("That PDF is a scan (pictures of pages), so it has no text to read. A PDF exported from Word, PowerPoint or a website works; a phone scan doesn't yet.");
  }
  const title = pdf.title ?? titleFromFile(o.fileName);
  const date = localDate(o.now ?? new Date());
  const dir = path.join(o.notesDir, "unsorted");
  fs.mkdirSync(dir, { recursive: true });
  let file = `${date}_${slug(title)}.md`;
  for (let k = 2; fs.existsSync(path.join(dir, file)); k++) file = `${date}_${slug(title)}-${k}.md`;
  const tmp = path.join(dir, `.${file}.tmp`);
  fs.writeFileSync(tmp, renderPdfNote({ title, fileName: o.fileName, date, hash, pages: pdf.pages, scannedPages: pdf.scannedPages }), "utf8");
  fs.renameSync(tmp, path.join(dir, file));
  return { status: "added", noteId: `unsorted/${file}`, title, pages: pdf.pages.length, scannedPages: pdf.scannedPages };
}
