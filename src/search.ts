import type { Db } from "./library/db.js";
import type { Note } from "./notes.js";
import { noteVersion } from "./study/cardgen.js";
import { tokenize } from "./retrieval.js";

/**
 * Full-text search over your notes with SQLite FTS5 (built into Node's SQLite: no extra packages). The index is a copy
 * of the note files, kept in step with them: a note that changed is re-indexed, a note that is gone is dropped. It
 * ranks with BM25, counting a match in a title or heading more than one in the body, and "shifts" finds "shift".
 * Search only chooses which notes to read; quotes are still checked word for word against the files themselves.
 */

export interface SearchHit {
  id: string;
  course: string;
  date: string;
  title: string;
  /** A short passage around the matches; matched words sit between \u0002 and \u0003. */
  snippet: string;
  /** Higher is more relevant. */
  score: number;
}

const headingsOf = (body: string) => (body.match(/^#{1,6}\s+.*$/gm) ?? []).map((h) => h.replace(/^#+\s+/, "")).join("\n");

/** Bring the index in line with these notes. Cheap when nothing changed. Returns how many notes were (re)indexed. */
export function syncIndex(db: Db, notes: Note[]): number {
  const have = new Map((db.prepare("SELECT id, version FROM note_index").all() as { id: string; version: string }[]).map((r) => [r.id, r.version]));
  const want = new Map(notes.map((n) => [n.id, n]));
  const del = db.prepare("DELETE FROM note_index WHERE id = ?");
  const ins = db.prepare("INSERT INTO note_index (id, course, date, version, title, headings, body) VALUES (?, ?, ?, ?, ?, ?, ?)");
  let changed = 0;
  db.exec("BEGIN");
  try {
    for (const id of have.keys()) if (!want.has(id)) del.run(id);
    for (const n of notes) {
      const v = noteVersion(n);
      if (have.get(n.id) === v) continue;
      if (have.has(n.id)) del.run(n.id);
      ins.run(n.id, n.course, n.date, v, n.title, headingsOf(n.body), n.body);
      changed++;
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return changed;
}

/** A search phrase as an FTS5 query: each meaningful word, any of them, so a partial match still ranks. */
export function ftsQuery(text: string): string {
  const words = [...new Set(tokenize(text))].slice(0, 24);
  return words.map((w) => `"${w.replace(/"/g, "")}"`).join(" OR ");
}

/** Notes matching a phrase, best first. `courses` limits the search (leave it out for every class). */
export function searchNotes(db: Db, text: string, o: { courses?: string[]; limit?: number } = {}): SearchHit[] {
  const q = ftsQuery(text);
  if (!q) return [];
  const scope = o.courses?.length ? `AND course IN (${o.courses.map(() => "?").join(",")})` : "";
  // bm25(): lower is better; weights follow the column order (id, course, date, version, title, headings, body)
  const rows = db
    .prepare(
      `SELECT id, course, date, title, snippet(note_index, 6, char(2), char(3), '…', 14) AS snippet,
              bm25(note_index, 0, 0, 0, 0, 6.0, 3.0, 1.0) AS rank
       FROM note_index WHERE note_index MATCH ? ${scope} ORDER BY rank LIMIT ?`,
    )
    .all(q, ...(o.courses ?? []), o.limit ?? 30) as { id: string; course: string; date: string; title: string; snippet: string; rank: number }[];
  return rows.map((r) => ({ id: r.id, course: r.course, date: r.date, title: r.title, snippet: r.snippet, score: -r.rank }));
}
