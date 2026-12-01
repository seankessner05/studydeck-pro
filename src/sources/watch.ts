import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SOURCE_EXT, importFile, type ImportResult } from "./import.js";
import type { OcrResult } from "./ocr.js";

/**
 * A folder on this computer that StudyDeck watches for PDFs. Drop a file in (or save one there) and it becomes an
 * Inbox note within a minute. The PDFs are only read, never moved or changed. Files already imported are recognised
 * by their contents and skipped, so restarting the app or renaming a file never makes a duplicate.
 */

export const DEFAULT_WATCH_DIR = path.join(os.homedir(), "Documents", "StudyDeck Inbox");

export interface SourceEvent {
  at: number;
  file: string;
  result?: ImportResult;
  error?: string;
}

export interface FolderWatcher {
  folder: string;
  /** Look for new or changed PDFs now. */
  scan(): Promise<void>;
  stop(): void;
  /** Recent imports and problems, newest first. */
  events(): SourceEvent[];
}

const MAX_EVENTS = 30;

function listPdfs(dir: string, depth = 0): string[] {
  if (depth > 2 || !fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listPdfs(p, depth + 1));
    else if (e.isFile() && SOURCE_EXT.test(e.name)) out.push(p);
  }
  return out;
}

export function watchFolder(o: { folder: string; notesDir: string; intervalMs?: number; settleMs?: number; onEvent?: (e: SourceEvent) => void; now?: () => number; read?: (img: Buffer) => Promise<OcrResult> }): FolderWatcher {
  const now = o.now ?? Date.now;
  const settleMs = o.settleMs ?? 3_000;
  /** path → "size:mtime" of the version last imported (or found broken), so it isn't read again until it changes */
  const done = new Map<string, string>();
  const events: SourceEvent[] = [];
  let running: Promise<void> | null = null;
  let again = false;

  const record = (e: SourceEvent) => {
    events.unshift(e);
    events.length = Math.min(events.length, MAX_EVENTS);
    o.onEvent?.(e);
  };

  const scanOnce = async () => {
    for (const file of listPdfs(o.folder)) {
      let st: fs.Stats;
      try {
        st = fs.statSync(file);
      } catch {
        continue; // deleted while scanning
      }
      const key = `${st.size}:${st.mtimeMs}`;
      if (done.get(file) === key) continue;
      // A file still being copied or downloaded changes size; wait until it has been still for a moment.
      if (now() - st.mtimeMs < settleMs) {
        again = true;
        continue;
      }
      try {
        const result = await importFile({ bytes: new Uint8Array(fs.readFileSync(file)), fileName: path.basename(file), notesDir: o.notesDir, read: o.read });
        done.set(file, key);
        if (result.status === "added") record({ at: now(), file: path.basename(file), result });
      } catch (e) {
        done.set(file, key); // don't retry a broken file every minute; it is retried when it changes
        record({ at: now(), file: path.basename(file), error: e instanceof Error ? e.message : String(e) });
      }
    }
  };

  const scan = async () => {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      // a few rounds at most: a file that is still changing after that is picked up by the next regular check
      for (let round = 0; round < 5; round++) {
        again = false;
        await scanOnce();
        if (!again) break;
        await new Promise((r) => setTimeout(r, settleMs));
      }
    })().finally(() => {
      running = null;
    });
    return running;
  };

  let watcher: fs.FSWatcher | undefined;
  let debounce: NodeJS.Timeout | undefined;
  try {
    watcher = fs.watch(o.folder, { recursive: true }, () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => void scan(), 1_000);
    });
  } catch {
    // no live events on this system: the regular check below still finds new files
  }
  const timer = setInterval(() => void scan(), o.intervalMs ?? 60_000);
  timer.unref();

  return {
    folder: o.folder,
    scan,
    stop: () => {
      watcher?.close();
      clearInterval(timer);
      clearTimeout(debounce);
    },
    events: () => [...events],
  };
}
