import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
// @ts-expect-error plain JS build script
import { buildIcons } from "../scripts/build-icons.mjs";

describe("the app's icon file", () => {
  it("holds exactly the Lucide icons the app names (run npm run icons after changing icon-names.js)", () => {
    const committed = fs.readFileSync(path.join(__dirname, "..", "public", "js", "lucide-icons.js"), "utf8");
    expect(committed).toBe(buildIcons());
  });
});
