import { afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Note } from "../src/notes";
import { closeStudyDbs, studyDb } from "../src/study/db";
import { ftsQuery, searchNotes, syncIndex } from "../src/search";
import { selectNotes } from "../src/retrieval";

afterAll(() => closeStudyDbs());
const note = (course: string, file: string, title: string, body: string, date = "2026-11-01"): Note => ({ id: `${course}/${file}`, course, file, date, title, sample: false, body } as Note);
const notes = [
  note("ECON300", "islm.md", "IS-LM and crowding out", "# IS-LM\n## Crowding out\nHigher government spending shifts the IS curve right and raises the interest rate, which crowds out investment."),
  note("ECON300", "solow.md", "Solow growth", "# Solow model\nThe steady state is where saving equals break-even investment. Capital per worker stops growing."),
  note("ECON301", "monopoly.md", "Monopoly pricing", "# Monopoly\nA monopolist sets marginal revenue equal to marginal cost, then reads the price off demand. Investment is not discussed."),
  note("ECON196", "adjusting.md", "Adjusting entries", "# Adjusting entries\nAccrued wages are recorded with a debit to wages expense."),
];

describe("full-text search over notes", () => {
  const db = studyDb(fs.mkdtempSync(path.join(os.tmpdir(), "sd-search-")));

  it("indexes notes once, re-indexes a changed one, and drops a deleted one", () => {
    expect(syncIndex(db, notes)).toBe(4);
    expect(syncIndex(db, notes)).toBe(0); // nothing changed
    const edited = [...notes.slice(0, 3), { ...notes[3], body: notes[3].body + "\nPrepaid rent is an asset." }];
    expect(syncIndex(db, edited)).toBe(1);
    expect(searchNotes(db, "prepaid rent").map((h) => h.id)).toEqual(["ECON196/adjusting.md"]);
    expect(syncIndex(db, notes.slice(0, 3))).toBe(0);
    expect(searchNotes(db, "prepaid rent")).toEqual([]);
    syncIndex(db, notes);
  });

  it("ranks the most relevant note first, counts titles and headings more, and finds word forms", () => {
    const hits = searchNotes(db, "Why does government spending crowd out investment?");
    expect(hits[0].id).toBe("ECON300/islm.md");
    expect(hits.map((h) => h.id)).toContain("ECON301/monopoly.md"); // mentions investment, ranks lower
    expect(hits[0].score).toBeGreaterThan(hits[hits.length - 1].score);
    // porter stemming: "shifting" finds "shifts", "saved" finds "saving"
    expect(searchNotes(db, "shifting")[0].id).toBe("ECON300/islm.md");
    expect(searchNotes(db, "saved")[0].id).toBe("ECON300/solow.md");
  });

  it("marks the matched words in a short passage, and can stay inside one class", () => {
    const [hit] = searchNotes(db, "marginal revenue");
    expect(hit.snippet).toContain("\u0002marginal\u0003 \u0002revenue\u0003");
    expect(searchNotes(db, "investment", { courses: ["ECON301"] }).map((h) => h.course)).toEqual(["ECON301"]);
  });

  it("turns a question into a safe query, and ignores filler words and stray quotes", () => {
    expect(ftsQuery('What is the "steady state"?')).toBe('"steady" OR "state"');
    expect(ftsQuery("the of and")).toBe("");
    expect(searchNotes(db, 'IS" OR body:*')).toBeInstanceOf(Array); // no FTS syntax gets through
  });

  it("lets chat pick notes by search relevance when they don't all fit", () => {
    const rel = new Map(searchNotes(db, "crowding out investment").map((h) => [h.id, h.score]));
    const budget = notes[0].body.length + 10; // room for one note
    expect(selectNotes(notes, "crowding out investment", budget, new Date("2026-11-02"), rel).notes.map((n) => n.id)).toEqual(["ECON300/islm.md"]);
    // with no search available it still works, on word counts
    expect(selectNotes(notes, "crowding out investment", budget, new Date("2026-11-02")).notes).toHaveLength(1);
  });
});
