import { describe, expect, it } from "vitest";
// @ts-expect-error plain JS module from the front end
import { TABS, hashFor, jumpTargets, parseHash, placeOf, viewFor } from "../public/js/nav.js";

type Place = { tab: string; sub: string };
const all: Place[] = TABS.flatMap((t: any) => t.subs.map((s: any) => ({ tab: t.id, sub: s.id })));

describe("the four tabs", () => {
  it("are Today, Practice, Learn and Library with their sub-screens, in order", () => {
    expect(TABS.map((t: any) => [t.id, t.label, t.icon])).toEqual([
      ["today", "Today", "today"], ["practice", "Practice", "practice"], ["learn", "Learn", "learn"], ["library", "Library", "library"],
    ]);
    expect(TABS.map((t: any) => t.subs.map((s: any) => `${s.id}:${s.label}`))).toEqual([
      ["today:Today", "progress:Progress"],
      ["quiz:Quiz", "problems:Problems", "flashcards:Flashcards", "tests:Practice tests", "mistakes:Mistakes"],
      ["ask:Ask", "tutor:Tutor", "graphs:Graphs"],
      ["notes:Notes", "inbox:Inbox"],
    ]);
  });
});

describe("where each sub-screen lives in the app", () => {
  it("maps every tab and sub-screen onto an existing view", () => {
    expect(viewFor("today", "today")).toEqual({ view: "study", studySub: "today" });
    expect(viewFor("today", "progress")).toEqual({ view: "study", studySub: "progress" });
    expect(viewFor("practice", "quiz")).toEqual({ view: "study", studySub: "quiz" });
    expect(viewFor("practice", "problems")).toEqual({ view: "study", studySub: "problems" });
    expect(viewFor("practice", "flashcards")).toEqual({ view: "study", studySub: "cards" });
    expect(viewFor("practice", "tests")).toEqual({ view: "study", studySub: "exam" });
    expect(viewFor("practice", "mistakes")).toEqual({ view: "study", studySub: "mistakes" });
    expect(viewFor("learn", "ask")).toEqual({ view: "chat" });
    expect(viewFor("learn", "tutor")).toEqual({ view: "study", studySub: "tutor" });
    expect(viewFor("learn", "graphs")).toEqual({ view: "study", studySub: "graphs" });
    expect(placeOf("study", "graphs")).toEqual({ tab: "learn", sub: "graphs" });
    expect(viewFor("library", "notes")).toEqual({ view: "notes" });
    expect(viewFor("library", "inbox")).toEqual({ view: "notes", course: "unsorted" });
  });

  it("finds the tab and sub-screen for a view, the other way round", () => {
    for (const p of all) {
      const v = viewFor(p.tab, p.sub);
      expect(placeOf(v.view, v.studySub), `${p.tab}/${p.sub}`).toEqual(p.tab === "library" && p.sub === "inbox" ? { tab: "library", sub: "notes" } : p);
    }
    expect(placeOf("study", "match")).toEqual({ tab: "practice", sub: "flashcards" });
    expect(placeOf("study", "nonsense")).toEqual({ tab: "today", sub: "today" });
  });
});

describe("links", () => {
  it("round-trips every place through the address bar", () => {
    for (const p of all) expect(parseHash(hashFor(p))).toEqual(p);
    expect(hashFor({ tab: "practice", sub: "quiz" })).toBe("#/practice/quiz");
  });

  it("opens a tab's first sub-screen when the sub-screen is missing or unknown", () => {
    expect(parseHash("#/practice")).toEqual({ tab: "practice", sub: "quiz" });
    expect(parseHash("#/learn/nope")).toEqual({ tab: "learn", sub: "ask" });
  });

  it("opens Today for broken links, and keeps old quiz and problem links working", () => {
    expect(parseHash("")).toEqual({ tab: "today", sub: "today" });
    expect(parseHash("#/nope/x")).toEqual({ tab: "today", sub: "today" });
    expect(parseHash("#")).toEqual({ tab: "today", sub: "today" });
    expect(parseHash("#/quiz")).toEqual({ tab: "practice", sub: "quiz" });
    expect(parseHash("#/problems")).toEqual({ tab: "practice", sub: "problems" });
  });
});

describe("⌘K jump targets", () => {
  const courses = [{ id: "ECON301", name: "Intermediate Microeconomics" }, { id: "ECON300", name: "Intermediate Macroeconomics" }];

  it("lists every screen when nothing is typed", () => {
    const r = jumpTargets("", courses);
    expect(r.filter((x: any) => x.kind === "screen")).toHaveLength(all.length);
    expect(r.find((x: any) => x.sub === "tests")).toMatchObject({ kind: "screen", tab: "practice", sub: "tests", label: "Practice tests", hint: "Practice" });
  });

  it("ranks label starts first, then word starts, then anywhere, at most 8", () => {
    expect(jumpTargets("pr", courses).map((x: any) => x.label).slice(0, 3)).toEqual(["Progress", "Problems", "Practice tests"]); // ties keep the tabs' order
    expect(jumpTargets("tests", courses)[0]).toMatchObject({ kind: "screen", sub: "tests" });
    expect(jumpTargets("macro", courses)[0]).toMatchObject({ kind: "class", course: "ECON300", label: "Intermediate Macroeconomics", hint: "ECON300" });
    expect(jumpTargets("econ301", courses)[0]).toMatchObject({ kind: "class", course: "ECON301" });
    expect(jumpTargets("all", courses)[0]).toMatchObject({ kind: "class", course: "all", label: "All classes" });
    expect(jumpTargets("e", courses).length).toBeLessThanOrEqual(8);
    expect(jumpTargets("zzz", courses)).toEqual([]);
  });
});
