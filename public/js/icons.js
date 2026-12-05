import { LUCIDE } from "./icon-names.js";
import { NODES } from "./lucide-icons.js";

// ---- Icons ----
// Lucide icons (only the ones the app uses, copied into lucide-icons.js by scripts/build-icons.mjs), drawn as inline SVG in the
// current text colour. Icons are decorative (aria-hidden): every button that has one also has a visible label or an
// aria-label. The app refers to icons by its own short names, mapped to Lucide names here.



const attrs = (a) => Object.entries(a).map(([k, v]) => `${k}="${String(v).replace(/"/g, "&quot;")}"`).join(" ");
const cache = new Map();

function shapes(name) {
  if (cache.has(name)) return cache.get(name);
  const node = NODES[LUCIDE[name]];
  const svg = node ? node.map(([tag, a]) => `<${tag} ${attrs(a)}/>`).join("") : "";
  cache.set(name, svg);
  return svg;
}

/** An icon as an HTML string. `cls` sets its size (default 1.1em) and anything else. */
export function icon(name, cls = "") {
  if (!LUCIDE[name]) return "";
  return `<svg class="inline-block shrink-0 align-[-0.15em] ${cls || "h-[1.1em] w-[1.1em]"}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${shapes(name)}</svg>`;
}

export const ICON_NAMES = Object.keys(LUCIDE);
