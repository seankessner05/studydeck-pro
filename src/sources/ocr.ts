import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";
import { createWorker, type Worker } from "tesseract.js";

/**
 * Reading text from pictures (scanned PDF pages, photos of handouts) with Tesseract.js: free, local, offline. The
 * engine and the English language data are installed with the app, so nothing is downloaded or sent anywhere.
 *
 * Tesseract reads print well and handwriting badly. It scores every line it reads, so only lines it is sure of are
 * kept: a printed question survives, a scribbled answer is left out rather than turned into nonsense that later
 * quizzes would quote.
 */

/** A line is kept only when Tesseract is at least this sure of it (0-100). Printed text scores about 75-95. */
export const MIN_LINE_CONFIDENCE = 70;

export interface OcrResult {
  text: string;
  linesKept: number;
  linesSeen: number;
}

export interface GrayImage {
  gray: Uint8Array;
  width: number;
  height: number;
}

/** A grayscale image as a PNG file (what Tesseract reads), using only Node's built-in compression. */
export function encodePng(img: GrayImage): Buffer {
  const { gray, width: w, height: h } = img;
  const raw = Buffer.alloc((w + 1) * h);
  for (let y = 0; y < h; y++) raw.set(gray.subarray(y * w, y * w + w), y * (w + 1) + 1); // filter byte 0 per row
  const chunk = (type: string, body: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    const typed = Buffer.concat([Buffer.from(type, "latin1"), body]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(typed));
    return Buffer.concat([len, typed, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bits per sample; colour type 0 (gray), default compression, filter and no interlace
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

/**
 * An image object from PDF.js as grayscale. kind 1: 1 bit per pixel (rows padded to whole bytes, 1 = white),
 * kind 2: RGB, kind 3: RGBA.
 */
export function toGray(img: { width: number; height: number; kind: number; data: Uint8Array | Uint8ClampedArray }): GrayImage {
  const { width: w, height: h, kind, data } = img;
  const gray = new Uint8Array(w * h);
  if (kind === 1) {
    const rowBytes = Math.ceil(w / 8);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) gray[y * w + x] = (data[y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0;
  } else {
    const ch = kind === 2 ? 3 : 4;
    for (let i = 0; i < w * h; i++) gray[i] = Math.round(0.299 * data[i * ch] + 0.587 * data[i * ch + 1] + 0.114 * data[i * ch + 2]);
  }
  return { gray, width: w, height: h };
}

const require = createRequire(import.meta.url);
const LANG_PATH = path.join(path.dirname(require.resolve("@tesseract.js-data/eng/package.json")), "4.0.0_best_int");

interface TLine {
  text: string;
  confidence: number;
}

/** One OCR engine for the whole app: started on first use, reused, and shut down after a minute of quiet. */
class Engine {
  private worker: Promise<Worker> | null = null;
  private idle: NodeJS.Timeout | undefined;
  private queue: Promise<unknown> = Promise.resolve();

  private get(): Promise<Worker> {
    this.worker ??= createWorker("eng", 1, { langPath: LANG_PATH, gzip: true, cacheMethod: "none", logger: () => {}, errorHandler: () => {} });
    return this.worker;
  }

  /** Read one image file (PNG or JPEG bytes). Calls run one at a time. */
  read(image: Buffer): Promise<OcrResult> {
    const run = async (): Promise<OcrResult> => {
      clearTimeout(this.idle);
      const w = await this.get();
      const r = await w.recognize(image, {}, { blocks: true, text: false });
      const lines: TLine[] = (r.data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
      // a line needs real letters as well as confidence: "| ®" can score well and mean nothing
      const kept = lines.filter((l) => l.confidence >= MIN_LINE_CONFIDENCE && l.text.replace(/[^A-Za-z]/g, "").length >= 3);
      this.idle = setTimeout(() => void this.stop(), 60_000);
      this.idle.unref();
      return { text: kept.map((l) => l.text.trim()).join("\n"), linesKept: kept.length, linesSeen: lines.length };
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  async stop(): Promise<void> {
    clearTimeout(this.idle);
    const w = this.worker;
    this.worker = null;
    if (w) await (await w).terminate();
  }
}

export const ocr = new Engine();
