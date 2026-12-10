import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/** The interface uses drawn icons and plain words, never emoji: they look different on every device and read as gimmicky. */
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}\u{2705}\u{274C}\u{2300}-\u{2317}\u{2319}-\u{23FF}\u{25B6}\u{25C0}]/u;

describe("no emoji in the interface", () => {
  it("index.html and every front-end module are emoji-free", () => {
    const dir = path.join(__dirname, "..", "public");
    const files = ["index.html", ...fs.readdirSync(path.join(dir, "js")).filter((f) => f.endsWith(".js")).map((f) => `js/${f}`)];
    const hits: string[] = [];
    for (const f of files) {
      fs.readFileSync(path.join(dir, f), "utf8").split("\n").forEach((line, i) => {
        const m = line.match(EMOJI);
        if (m) hits.push(`${f}:${i + 1} ${m[0]}`);
      });
    }
    expect(hits).toEqual([]);
  });

  it("no screen sends you to the sidebar, which no longer exists", () => {
    const dir = path.join(__dirname, "..", "public");
    const src = path.join(__dirname, "..", "src");
    const server = [...fs.readdirSync(src).filter((f) => f.endsWith(".ts")).map((f) => `../src/${f}`), ...fs.readdirSync(path.join(src, "study")).filter((f) => f.endsWith(".ts")).map((f) => `../src/study/${f}`)];
    const files = ["index.html", ...fs.readdirSync(path.join(dir, "js")).filter((f) => f.endsWith(".js")).map((f) => `js/${f}`), ...server];
    const hits = files.flatMap((f) => fs.readFileSync(path.join(dir, f), "utf8").split("\n").map((l, i) => [f, i + 1, l] as const))
      .filter(([, , l]) => /in the sidebar|⌘K<\/kbd> switch class/i.test(l) && !/^\s*(\/\/|<!--)/.test(l)).map(([f, n]) => `${f}:${n}`);
    expect(hits).toEqual([]);
  });
});
