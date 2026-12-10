import { ADAS } from "./adas.js";
import { ASUPPLY } from "./asupply.js";
import { DADAS } from "./dadas.js";
import { ISLM } from "./islm.js";
import { LABOR } from "./labor.js";
import { LOANABLE } from "./loanable.js";
import { PHILLIPS } from "./phillips.js";
import { SOLOW } from "./solow.js";
import type { GraphTemplate } from "./types.js";

/** The Macro final's graphs, in the order they're worth points on the exam. */
export const TEMPLATES: GraphTemplate[] = [DADAS, PHILLIPS, ASUPPLY, ADAS, ISLM, LOANABLE, SOLOW, LABOR];

export const templateById = (id: string): GraphTemplate | undefined => TEMPLATES.find((t) => t.id === id);

/** The graph library for a class: the Macro set for a class whose name says Macro, nothing for any other class yet. */
export function templatesFor(course: { name: string }): GraphTemplate[] {
  return /macro/i.test(course.name) ? TEMPLATES.filter((t) => t.subject === "macro") : [];
}
