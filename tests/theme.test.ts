import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/** The Night study tokens in public/input.css, and whether text drawn with them stays readable (WCAG 4.5:1). */
const css = fs.readFileSync(path.join(__dirname, "..", "public", "input.css"), "utf8");
const token = (name: string): string => {
  const m = css.match(new RegExp(`--${name}:\\s*([^;]+);`));
  if (!m) throw new Error(`no --${name} in input.css`);
  return m[1].trim();
};

function luminance(hex: string): number {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe("Night study theme", () => {
  it("uses the violet accent and the night background", () => {
    expect(token("color-brand-500").toLowerCase()).toBe("#8b5cf6");
    expect(token("color-ink-900").toLowerCase()).toBe("#080b16");
  });

  it("keeps accent text readable on white in light mode", () => {
    expect(contrast(token("color-brand-600"), "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("color-brand-700"), "#ffffff")).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps accent and muted text readable on the night background", () => {
    expect(contrast(token("color-brand-300"), token("color-ink-900"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("color-muted"), token("color-ink-900"))).toBeGreaterThanOrEqual(4.5);
  });

  it("sets Inter for text and JetBrains Mono for labels", () => {
    expect(token("font-sans")).toMatch(/^"Inter/);
    expect(token("font-mono")).toMatch(/^"JetBrains Mono"/);
  });

  it("keeps white text readable on violet fills (buttons, chips, your question)", () => {
    expect(contrast("#ffffff", token("color-brand-600"))).toBeGreaterThanOrEqual(4.5);
    expect(css).toMatch(/\.sd-btn \{[^}]*linear-gradient\(135deg, var\(--color-brand-600\)/);
    const dir = path.join(__dirname, "..", "public");
    const files = ["index.html", ...fs.readdirSync(path.join(dir, "js")).map((f) => `js/${f}`)];
    const weak = files.flatMap((f) => fs.readFileSync(path.join(dir, f), "utf8").split("\n").map((l, i) => [f, i + 1, l] as const))
      .filter(([, , l]) => /\bbg-brand-500\b[^"`]*\btext-white\b|\btext-white\b[^"`]*\bbg-brand-500\b/.test(l)).map(([f, n]) => `${f}:${n}`);
    expect(weak).toEqual([]);
  });

  it("keeps the exam countdown readable in light mode", () => {
    expect(contrast("#b45309", "#ffffff")).toBeGreaterThanOrEqual(4.5); // amber-700
    const html = fs.readFileSync(path.join(__dirname, "..", "public", "index.html"), "utf8");
    expect(html).toMatch(/id="scopeCountdown"[^>]*text-amber-700/);
  });
});
