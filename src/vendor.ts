import path from "node:path";
import { fileURLToPath } from "node:url";
import express, { type Express } from "express";

/**
 * Libraries and fonts the page uses, served from the app's own installed copies so StudyDeck never loads anything
 * from the internet (the content policy only allows this address anyway). URL segment under /vendor → folder in
 * node_modules. Folders are never listed.
 */
export const VENDOR: Record<string, string> = {
  katex: "katex/dist",
  lucide: "lucide/dist/umd",
  "auto-animate": "@formkit/auto-animate",
  split: "split.js/dist",
  marked: "marked/lib",
  dompurify: "dompurify/dist",
  "fonts/inter": "@fontsource-variable/inter",
  "fonts/jetbrains-mono": "@fontsource/jetbrains-mono",
};

const NODE_MODULES = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "node_modules");

export function mountVendor(app: Express): void {
  for (const [url, dir] of Object.entries(VENDOR)) {
    app.use(`/vendor/${url}`, express.static(path.join(NODE_MODULES, dir), { index: false }));
  }
}
