import { icon } from "./icons.js";
import { $, esc, state } from "./core.js";
import { renderMarkdown } from "./chat.js";
import { loadNotes, refreshState } from "./shell.js";

// ---- source panel + hover preview ----
export const norm = (s) => s.toLowerCase().replace(/[*_`|>#]/g, " ").replace(/[^\p{L}\p{N}.%/+−=-]+/gu, " ").replace(/\s+/g, " ").trim();
export const noteCache = new Map();
export const getNote = (id) => {
  if (!noteCache.has(id)) {
    const [course, file] = id.split("/");
    noteCache.set(id, fetch(`/api/notes/${encodeURIComponent(course)}/${encodeURIComponent(file)}`).then((r) => (r.ok ? r.json() : null)));
  }
  return noteCache.get(id);
};

/** Find the block (paragraph, bullet, table cell) that contains the quote, else the one sharing the most words. */
export function findPassage(root, quote) {
  const blocks = [...root.querySelectorAll("p, li, td, h1, h2, h3, blockquote")];
  const q = norm(quote);
  let best = blocks.find((b) => norm(b.textContent).includes(q));
  if (!best) {
    const words = new Set(q.split(" "));
    let top = 0;
    for (const b of blocks) {
      const s = norm(b.textContent).split(" ").filter((w) => words.has(w)).length;
      if (s > top) { top = s; best = b; }
    }
  }
  return best;
}

export let openNoteId = "";
export async function openSource(id, quote) {
  const note = await getNote(id);
  if (!note) return;
  openNoteId = id;
  $("source").classList.remove("hidden");
  $("source").classList.add("flex", "slide-in");
  $("sourceTitle").textContent = note.label + (note.sample ? "  · sample" : "");
  $("sourceBody").innerHTML = renderMarkdown(note.body);
  $("sourceBody").scrollTop = 0;
  renderToc();
  splitForSource(true);
  const movable = state.source === "notes";
  $("moveWrap").classList.toggle("hidden", !movable);
  $("moveWrap").classList.toggle("flex", movable);
  if (movable) $("moveSelect").innerHTML = state.courses.filter((c) => !c.archived).map((c) => `<option value="${esc(c.id)}" ${c.id === note.course ? "selected" : ""}>${esc(c.id === "unsorted" ? "Inbox" : c.id + " · " + c.name)}</option>`).join("");
  const best = quote && findPassage($("sourceBody"), quote);
  if (best) { best.classList.add("hl"); best.scrollIntoView({ block: "center", behavior: "smooth" }); }
}

export function closeSource() {
  $("source").classList.add("hidden");
  $("source").classList.remove("flex");
  openNoteId = "";
  splitForSource(false);
}

// ---- a long note gets a contents list that follows the reading position ----
function renderToc() {
  const heads = [...$("sourceBody").querySelectorAll("h2")];
  const toc = $("sourceToc");
  toc.classList.toggle("hidden", heads.length < 3);
  toc.classList.toggle("flex", heads.length >= 3);
  if (heads.length < 3) { toc.innerHTML = ""; return; }
  heads.forEach((h, i) => { h.id = `src-h-${i}`; });
  toc.innerHTML = heads.map((h, i) => `<a href="#" data-toc="${i}" class="${i === 0 ? "on" : ""}">${esc(h.textContent)}</a>`).join("");
}
function tocFollow() {
  const body = $("sourceBody");
  const heads = [...body.querySelectorAll("h2[id^=src-h-]")];
  if (!heads.length) return;
  const top = body.getBoundingClientRect().top + 24;
  let cur = 0;
  heads.forEach((h, i) => { if (h.getBoundingClientRect().top <= top) cur = i; });
  $("sourceToc").querySelectorAll("[data-toc]").forEach((a) => a.classList.toggle("on", Number(a.dataset.toc) === cur));
}

// ---- on a wide screen in Learn, the source opens beside the answer in a pane you can resize (Split.js) ----
let split = null;
async function splitForSource(open) {
  const want = open && innerWidth >= 1024 && state.view === "chat";
  if (!want) { split?.destroy(); split = null; document.body.classList.remove("is-split"); $("mainCol").style.flexBasis = ""; $("source").style.flexBasis = ""; return; }
  if (split) return;
  const { default: Split } = await import("/vendor/split/split.es.js");
  if (split || $("source").classList.contains("hidden")) return;
  document.body.classList.add("is-split");
  split = Split(["#mainCol", "#source"], {
    sizes: [60, 40], minSize: [420, 320], gutterSize: 14,
    elementStyle: (_d, size, gutter) => ({ "flex-basis": `calc(${size}% - ${gutter}px)` }),
    gutterStyle: (_d, gutter) => ({ "flex-basis": `${gutter}px` }),
  });
}

/** Re-check the side-by-side layout after moving to another screen or resizing. */
export function refreshSourceLayout() { splitForSource(!$("source").classList.contains("hidden")); }

export function initSourcePanel() {
  addEventListener("resize", refreshSourceLayout);
  $("sourceToc").addEventListener("click", (e) => {
    const a = e.target.closest("[data-toc]");
    if (!a) return;
    e.preventDefault();
    document.getElementById(`src-h-${a.dataset.toc}`)?.scrollIntoView({ block: "start", behavior: "smooth" });
  });
  $("sourceBody").addEventListener("scroll", tocFollow, { passive: true });
}

export async function moveNoteTo(id, target) {
  const [course, file] = id.split("/");
  const res = await fetch(`/api/notes/${encodeURIComponent(course)}/${encodeURIComponent(file)}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ course: target }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return alert(data.error || "Couldn't move that note.");
  noteCache.clear();
  await Promise.all([refreshState(), loadNotes()]);
  if (openNoteId === id) { if (state.view === "notes" || state.course === "all" || state.course === target) openSource(data.id); else closeSource(); }
}

export let previewFor = null;
export async function showPreview(chip) {
  previewFor = chip;
  const p = $("preview");
  const r = chip.getBoundingClientRect();
  const place = () => {
    p.style.left = Math.max(8, Math.min(r.left, innerWidth - p.offsetWidth - 8)) + "px";
    p.style.top = (r.top > 150 ? r.top - p.offsetHeight - 8 : r.bottom + 8) + "px";
  };
  const head = `<div class="mb-1 font-extrabold opacity-70">${esc(chip.dataset.label)}</div>`;
  p.innerHTML = chip.dataset.why ? head + `${icon("warn")} ${esc(chip.dataset.why)}` : head + "…";
  p.classList.remove("hidden");
  place();
  if (!chip.dataset.id || chip.dataset.why) return;
  const note = await getNote(chip.dataset.id);
  if (previewFor !== chip || !note) return;
  const tmp = document.createElement("div");
  tmp.innerHTML = renderMarkdown(note.body);
  const passage = chip.dataset.quote ? findPassage(tmp, chip.dataset.quote) : null;
  const text = passage ? passage.textContent : note.body.slice(0, 200);
  p.innerHTML = head + `“${esc(text.length > 280 ? text.slice(0, 280) + "…" : text)}”<div class="mt-1.5 text-[10px] opacity-60">Click to open the note</div>`;
  place();
}
export function hidePreview() { previewFor = null; $("preview").classList.add("hidden"); }