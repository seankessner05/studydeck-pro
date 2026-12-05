import fs from "node:fs";
import path from "node:path";
import type { Course } from "./courses.js";
import type { Note } from "./notes.js";

/**
 * Copies recorded class notes (Granola recordings filed under a class) into an Obsidian vault, one folder per class,
 * so they can be read and linked there. One way only, and careful: a file it wrote before is never overwritten (you may
 * have edited it), and a lecture the vault already has anywhere (your own class folders, the Granola inbox) is skipped.
 * Nothing here runs unless the owner has turned it on in settings with a vault and a folder.
 */

export interface VaultExport {
  added: string[];
  skipped: { note: string; why: string }[];
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const SKIP_DIRS = new Set([".obsidian", ".git", ".trash", "node_modules"]);

/** "ECON301" → "ECON 301" (how class folders are usually named by hand). */
const spaced = (id: string) => id.replace(/^([A-Za-z]+)(\d)/, "$1 $2");

const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3));

/** A title as a file name: no characters that break paths on a Mac, Windows or in Obsidian links. */
export function safeName(title: string): string {
  return title
    .replace(/[\\/]/g, "-")
    .replace(/\s*[:?*"|#^[\]]+\s*/g, " - ")
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .replace(/(\s-\s)+/g, " - ")
    .replace(/^[\s.-]+|[\s.-]+$/g, "")
    .slice(0, 120) || "Untitled";
}

/** The vault's own folder for a class (e.g. "ECON 301 — Micro Retake"), or "ECON 301 — Microeconomics" if it has none. */
export function vaultClassFolder(vault: string, course: Course): string {
  const code = spaced(course.id).toLowerCase();
  const found = scanDirs(vault, 4).map((d) => path.basename(d)).find((name) => name.toLowerCase().startsWith(code) || name.toLowerCase().startsWith(course.id.toLowerCase()));
  return found ?? `${spaced(course.id)} — ${course.name}`;
}

function scanDirs(root: string, depth: number, skip?: string): string[] {
  const out: string[] = [];
  const walk = (dir: string, d: number) => {
    if (d > depth) return;
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (!e.isDirectory() || SKIP_DIRS.has(e.name)) continue;
      const p = path.join(dir, e.name);
      if (skip && p === skip) continue;
      out.push(p);
      walk(p, d + 1);
    }
  };
  walk(root, 0);
  return out;
}

interface Known { date: string; classCode: string | null; words: Set<string> }

/** Every note already in the vault with a date in its name, with its class when its folders say which. */
function vaultLectures(vault: string, exportDir: string, courses: Course[]): Known[] {
  const known: Known[] = [];
  const codes = courses.map((c) => ({ id: c.id, keys: [spaced(c.id).toLowerCase(), c.id.toLowerCase()] }));
  for (const dir of [vault, ...scanDirs(vault, 6, exportDir)]) {
    let files: string[];
    try { files = fs.readdirSync(dir).filter((f) => f.endsWith(".md")); } catch { continue; }
    const rel = path.relative(vault, dir).toLowerCase();
    const classCode = codes.find((c) => c.keys.some((k) => rel.split(path.sep).some((seg) => seg.startsWith(k))))?.id ?? null;
    for (const f of files) {
      const iso = f.match(/(\d{4})-(\d{2})-(\d{2})/);
      const us = f.match(/\((\w{3})\w*\.? (\d{1,2}), (\d{4})\)/);
      let date = "";
      if (iso) date = `${iso[1]}-${iso[2]}-${iso[3]}`;
      else if (us && MONTHS.includes(us[1].toLowerCase())) date = `${us[3]}-${String(MONTHS.indexOf(us[1].toLowerCase()) + 1).padStart(2, "0")}-${us[2].padStart(2, "0")}`;
      if (date) known.push({ date, classCode, words: words(f.replace(/\.md$/, "")) });
    }
  }
  return known;
}

/** Same lecture: same day and same class, or (when the vault file's class isn't known) mostly the same title words. */
function alreadyThere(n: Note, known: Known[]): boolean {
  const mine = words(n.title);
  return known.some((k) => {
    if (k.date !== n.date) return false;
    if (k.classCode) return k.classCode === n.course;
    if (!mine.size) return false;
    const shared = [...mine].filter((w) => k.words.has(w)).length;
    return shared / mine.size >= 0.5;
  });
}

export function exportToVault(o: { vault: string; folder: string; courses: Course[]; notes: Note[] }): VaultExport {
  const root = path.resolve(o.vault);
  const exportDir = path.resolve(root, o.folder);
  if (path.isAbsolute(o.folder) || !exportDir.startsWith(root + path.sep)) throw new Error("The StudyDeck folder must be inside the vault.");
  const result: VaultExport = { added: [], skipped: [] };
  const byId = new Map(o.courses.map((c) => [c.id, c]));

  // recorded class notes only, one per lecture (Granola sometimes saved the same meeting twice: keep the fuller copy)
  const lectures = new Map<string, Note>();
  for (const n of o.notes) {
    if (n.sample || !n.granolaId || n.course === "unsorted" || !byId.has(n.course)) continue; // the Inbox is not a class
    const key = `${n.course}|${n.date}|${n.title.trim().toLowerCase()}`;
    const had = lectures.get(key);
    if (!had || n.body.length > had.body.length) lectures.set(key, n);
  }
  if (!lectures.size) return result;

  const known = vaultLectures(root, exportDir, o.courses);
  const folders = new Map<string, string>();
  for (const n of [...lectures.values()].sort((a, b) => a.date.localeCompare(b.date))) {
    const course = byId.get(n.course)!;
    if (!folders.has(n.course)) folders.set(n.course, vaultClassFolder(root, course));
    const classFolder = folders.get(n.course)!;
    const file = path.join(exportDir, classFolder, `${n.date} ${safeName(n.title)}.md`);
    if (fs.existsSync(file)) continue; // written before: yours now, never overwritten
    if (alreadyThere(n, known)) { result.skipped.push({ note: n.id, why: "already in the vault" }); continue; }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const front = ["---", `title: ${n.title.replace(/[\r\n]+/g, " ")}`, `class: ${classFolder}`, `date: ${n.date}`, "source: StudyDeck (Granola recording)", `studydeck_id: ${n.id}`, "tags: [studydeck, lecture]", "---", ""].join("\n");
    fs.writeFileSync(file, front + n.body.trimStart() + (n.body.endsWith("\n") ? "" : "\n"));
    result.added.push(path.relative(root, file).split(path.sep).join("/"));
  }
  return result;
}
