import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

/**
 * Read the text of a PDF, page by page, with Mozilla's PDF.js: free, local, nothing leaves the computer.
 * Only text the PDF really contains is read. A scanned page (a picture of paper) has no text layer, so it is reported
 * rather than guessed at.
 */

export interface PdfText {
  pages: string[];
  /** 1-based numbers of pages with (almost) no text: scans or pure pictures. */
  scannedPages: number[];
  /** The title stored inside the PDF, when there is a sensible one. */
  title?: string;
}

export class PdfError extends Error {}

/** A page with fewer characters than this is a picture with no text layer. A real slide can be short ("Questions?"). */
const MIN_PAGE_TEXT = 3;
export const MAX_PDF_BYTES = 30 * 1024 * 1024;
export const MAX_PDF_PAGES = 400;

interface TextItem {
  str: string;
  hasEOL?: boolean;
}

/** Join a page's text pieces into lines, mend words split by a line-end hyphen, and tidy spacing. */
export function pageText(items: TextItem[]): string {
  let out = "";
  for (const it of items) {
    if (typeof it.str !== "string") continue;
    out += it.str;
    if (it.hasEOL) out += "\n";
  }
  return out
    .replace(/­/g, "") // soft hyphens
    .replace(/(\p{L})-\n(\p{Ll})/gu, "$1$2") // "eco-\nnomics" → "economics"
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function extractPdf(bytes: Uint8Array): Promise<PdfText> {
  if (bytes.byteLength > MAX_PDF_BYTES) throw new PdfError(`That PDF is over ${MAX_PDF_BYTES / 1024 / 1024} MB.`);
  if (!(bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46)) throw new PdfError("That file isn't a PDF.");
  // No font programs, no system fonts, no network: text only. PDF.js takes ownership of the buffer it is given,
  // so it gets a copy and the caller's bytes stay usable (for hashing, for a second try).
  const task = getDocument({ data: bytes.slice(), disableFontFace: true, useSystemFonts: false, enableXfa: false, stopAtErrors: false, verbosity: 0 });
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    await task.destroy().catch(() => {});
    const msg = e instanceof Error ? e.message : "";
    throw new PdfError(/password/i.test(msg) ? "That PDF is password-protected. Open it, save a copy without a password, and add that." : "That PDF couldn't be read. It may be damaged.");
  }
  try {
    if (doc.numPages > MAX_PDF_PAGES) throw new PdfError(`That PDF has ${doc.numPages} pages; the most is ${MAX_PDF_PAGES}. Split it into parts.`);
    const pages: string[] = [];
    const scannedPages: number[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const t = pageText(content.items as TextItem[]);
      pages.push(t);
      if (t.replace(/\s/g, "").length < MIN_PAGE_TEXT) scannedPages.push(i);
      page.cleanup();
    }
    let title: string | undefined;
    try {
      const meta = await doc.getMetadata();
      const t = (meta.info as Record<string, unknown> | undefined)?.Title;
      // Many PDFs carry junk titles ("Microsoft Word - lecture3.docx", "untitled"): keep only a plain, real one.
      if (typeof t === "string" && t.trim().length >= 4 && t.length <= 120 && !/^(untitled|microsoft|document|slide|presentation|\d+$)/i.test(t.trim()) && !/\.(docx?|pptx?|pdf)$/i.test(t.trim())) title = t.trim();
    } catch {
      // no metadata is fine
    }
    return { pages, scannedPages, title };
  } finally {
    await task.destroy();
  }
}
