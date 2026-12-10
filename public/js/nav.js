// ---- Navigation model ----
// The four tabs on top and their sub-screens, and how each maps onto the app's three existing views
// (chat, notes, study + study sub-screen). Pure: no imports and no DOM, so it can be tested on its own.
// `row`: whether the tab shows its sub-screens as a second row (Today and Library reach theirs by links instead).

export const TABS = [
  { id: "today", label: "Today", icon: "today", row: false, subs: [{ id: "today", label: "Today" }, { id: "progress", label: "Progress" }] },
  {
    id: "practice", label: "Practice", icon: "practice", row: true,
    subs: [{ id: "quiz", label: "Quiz" }, { id: "problems", label: "Problems" }, { id: "flashcards", label: "Flashcards" }, { id: "tests", label: "Practice tests" }, { id: "mistakes", label: "Mistakes" }],
  },
  { id: "learn", label: "Learn", icon: "learn", row: true, subs: [{ id: "ask", label: "Ask" }, { id: "tutor", label: "Tutor" }, { id: "graphs", label: "Graphs" }] },
  { id: "library", label: "Library", icon: "library", row: false, subs: [{ id: "notes", label: "Notes" }, { id: "inbox", label: "Inbox" }] },
];

const HOME = { tab: "today", sub: "today" };
/** study sub-screen → its place under the tabs (the study screens keep their old names inside the app) */
const STUDY_PLACE = {
  today: ["today", "today"], progress: ["today", "progress"], quiz: ["practice", "quiz"], problems: ["practice", "problems"],
  cards: ["practice", "flashcards"], match: ["practice", "flashcards"], exam: ["practice", "tests"], mistakes: ["practice", "mistakes"],
  tutor: ["learn", "tutor"], graphs: ["learn", "graphs"],
};

const tabOf = (id) => TABS.find((t) => t.id === id);

/** Which existing view shows a tab's sub-screen. */
export function viewFor(tab, sub) {
  if (tab === "learn" && sub === "ask") return { view: "chat" };
  if (tab === "library") return sub === "inbox" ? { view: "notes", course: "unsorted" } : { view: "notes" };
  const study = Object.entries(STUDY_PLACE).find(([, [t, s]]) => t === tab && s === sub && sub !== "match");
  return study ? { view: "study", studySub: study[0] } : { view: "study", studySub: "today" };
}

/** The tab and sub-screen an existing view belongs to. */
export function placeOf(view, studySub) {
  if (view === "chat") return { tab: "learn", sub: "ask" };
  if (view === "notes") return { tab: "library", sub: "notes" };
  const p = STUDY_PLACE[studySub];
  return p ? { tab: p[0], sub: p[1] } : { ...HOME };
}

/** "#/practice/quiz" → { tab, sub }. Unknown tabs open Today; old links like "#/quiz" still find their screen. */
export function parseHash(hash) {
  const [a, b] = String(hash || "").replace(/^#\/?/, "").split("/").filter(Boolean);
  const t = tabOf(a);
  if (t) return { tab: t.id, sub: t.subs.some((s) => s.id === b) ? b : t.subs[0].id };
  if (a && !b) {
    const old = TABS.find((x) => x.id === "practice").subs.find((s) => s.id === a);
    if (old) return { tab: "practice", sub: old.id };
  }
  return { ...HOME };
}

export const hashFor = ({ tab, sub }) => `#/${tab}/${sub}`;

/**
 * What ⌘K can jump to for what was typed: every screen and every class. Label starts rank first, then word starts,
 * then anywhere; ties keep the tabs' order. At most 8.
 */
export function jumpTargets(query, courses) {
  const screens = TABS.flatMap((t) => t.subs.map((s) => ({ kind: "screen", tab: t.id, sub: s.id, label: s.label, hint: t.label, text: s.label })));
  const classes = [{ kind: "class", course: "all", label: "All classes", hint: "Everything", text: "All classes" },
    ...courses.map((c) => ({ kind: "class", course: c.id, label: c.name, hint: c.id, text: `${c.name} ${c.id}` }))];
  const q = String(query || "").trim().toLowerCase();
  const strip = ({ text, ...rest }) => rest;
  if (!q) return screens.map(strip);
  const rank = (text) => {
    const t = text.toLowerCase();
    if (t.startsWith(q)) return 0;
    if (t.split(/\s+/).some((w) => w.startsWith(q))) return 1;
    return t.includes(q) ? 2 : -1;
  };
  return [...screens, ...classes]
    .map((x, i) => ({ x, i, r: rank(x.text) }))
    .filter((e) => e.r >= 0)
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .slice(0, 8)
    .map((e) => strip(e.x));
}
