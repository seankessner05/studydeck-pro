// ---- Icons ----
// Lucide icons (loaded once by index.html from the app's own copy as window.lucide), drawn as inline SVG in the
// current text colour. Icons are decorative (aria-hidden): every button that has one also has a visible label or an
// aria-label. The app refers to icons by its own short names, mapped to Lucide names here.

const LUCIDE = {
  today: "Sun", cards: "Layers", quiz: "ListChecks", problems: "Calculator", tutor: "GraduationCap", exam: "FileCheck2",
  progress: "ChartNoAxesColumn", chat: "MessageCircle", notes: "FileText", study: "BookOpen", game: "Gamepad2", save: "Save",
  trash: "Trash2", download: "Download", doctor: "Activity", theme: "Moon", search: "Search", sparkles: "LayoutGrid",
  inbox: "Inbox", trend: "TrendingUp", finance: "Landmark", ledger: "BookOpenCheck", book: "Book", hourglass: "Hourglass",
  pen: "PenLine", check: "Check", warn: "TriangleAlert", skip: "SkipForward", redo: "RotateCcw", pause: "Pause",
  // added with the new look
  practice: "Target", target: "Target", learn: "GraduationCap", library: "Library", chevron: "ChevronDown", plus: "Plus",
  upload: "CloudUpload", x: "X", menu: "EllipsisVertical", quote: "Quote", globe: "Globe", trophy: "Trophy", idea: "Lightbulb",
  square: "Square", checked: "SquareCheck", print: "Printer", steps: "Footprints", sprout: "Sprout",
};

const attrs = (a) => Object.entries(a).map(([k, v]) => `${k}="${String(v).replace(/"/g, "&quot;")}"`).join(" ");
const cache = new Map();

function shapes(name) {
  if (cache.has(name)) return cache.get(name);
  const node = globalThis.lucide?.icons?.[LUCIDE[name]];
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
