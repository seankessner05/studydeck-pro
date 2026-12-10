import { icon } from "./icons.js";
import { $, KIND_LABEL, courseName, courseOf, esc, fmtDate, hooks, iconFor, palette, plural, state } from "./core.js";
import { emptyState, messageEl, renderTryRow, scrollDown, updateAssistant } from "./chat.js";
import { loadStudyToday, renderStudy } from "./cards.js";
import { refreshAi, renderAi } from "./panels.js";
import { studyMoreBusy } from "./studyhub.js";
import { TABS, hashFor, placeOf, viewFor } from "./nav.js";
import { refreshSourceLayout } from "./notes.js";

// ---- sidebar ----
/** "5 DAYS" until a class's next exam (the nearest one for "all"), or "" when none is coming. */
export function countdown(id) {
  const e = (state.exams || []).filter((x) => id === "all" || x.course === id).sort((a, b) => a.daysLeft - b.daysLeft)[0];
  return !e ? "" : e.daysLeft <= 0 ? "TODAY" : `${e.daysLeft} ${e.daysLeft === 1 ? "DAY" : "DAYS"}`;
}

export function courseRow(id, name, sub, count, extra = "") {
  const active = state.course === id;
  const cd = countdown(id);
  const p = palette(id);
  return `<button data-course="${esc(id)}" class="group flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition ${active ? "bg-brand-50 ring-1 ring-brand-200 dark:bg-brand-500/15 dark:ring-brand-500/40" : "hover:bg-slate-50 dark:hover:bg-ink-700"}">
    <span class="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-base ${p.tile}">${iconFor(id)}</span>
    <span class="min-w-0 flex-1"><span class="block truncate text-sm font-bold ${active ? "text-brand-700 dark:text-brand-200" : ""}">${esc(name)}</span>
      <span class="block truncate text-[11px] font-medium text-slate-400">${esc(sub)}</span></span>${cd ? `<span class="shrink-0 font-mono text-[10.5px] text-amber-700 dark:text-warn">${cd}</span>` : ""}
    <span class="rounded-full px-2 py-0.5 text-[11px] font-extrabold tabular-nums ${extra || (active ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-500 dark:bg-ink-700 dark:text-slate-300")}">${count}</span></button>`;
}

export function visibleCourses() {
  return state.courses.filter((c) => !c.archived && c.id !== "unsorted" && (c.count > 0 || c.id === state.course));
}

export function renderSidebar() {
  const inbox = courseOf("unsorted");
  const rows = [courseRow("all", "All classes", "Everything", state.total)];
  for (const c of visibleCourses()) rows.push(courseRow(c.id, c.name, `${c.id}${c.latest ? " · last " + fmtDate(c.latest) : ""}`, c.count));
  if (inbox && inbox.count > 0) rows.push(courseRow("unsorted", "Inbox", "Notes that need a class", inbox.count, "bg-sun text-ink-900"));
  $("courses").innerHTML = rows.join("");
}

export function renderStreak() {
  const n = state.streak;
  $("streak").innerHTML = n > 0
    ? `<span class="text-lg">${icon("trend")}</span><span><b class="font-extrabold">${n}-day streak</b> <span class="font-medium opacity-70">${n >= 3 ? "· on a roll!" : "· keep it alive"}</span></span>`
    : `<span class="text-lg grayscale">${icon("trend")}</span><span class="font-medium opacity-80">Ask a question to start a streak</span>`;
}

// ---- header: the four tabs, the sub-screens of the open one, and the class switcher ----
const lastSub = {};
let ready = false;

/** Fill every [data-icon] placeholder in the static markup with its icon (once). */
export function fillIcons(root = document) {
  root.querySelectorAll("[data-icon]:empty").forEach((el) => { el.innerHTML = icon(el.dataset.icon); });
}

export function renderHeader() {
  const c = courseOf(state.course);
  const count = state.course === "all" ? state.total : c?.count ?? 0;
  $("scopeTitle").textContent = state.course === "all" ? "All classes" : courseName(state.course);
  $("scopeCode").textContent = state.course === "all" ? "ALL" : state.course === "unsorted" ? "INBOX" : state.course;
  const cd = countdown(state.course);
  $("scopeCountdown").textContent = cd;
  $("scopeCountdown").classList.toggle("hidden", !cd);
  $("notesCount").textContent = count;
  $("sourceBadge").classList.toggle("hidden", state.source !== "samples");
  $("sourceBadge").textContent = state.demo ? "Demo" : "Samples";
  const place = state.place || placeOf(state.view, state.study.sub);
  document.querySelectorAll("[data-tab]").forEach((t) => {
    const on = t.dataset.tab === place.tab;
    t.setAttribute("aria-selected", String(on));
    t.classList.toggle("is-on", on);
  });
  const tab = TABS.find((t) => t.id === place.tab);
  $("subnav").innerHTML = tab.subs.map((s) => `<button data-sub="${s.id}" aria-current="${s.id === place.sub ? "page" : "false"}">${esc(s.label)}</button>`).join("");
  $("clearBtn").classList.toggle("hidden", state.view !== "chat");
  // the sub-screen row lines up with the width of the screen below it
  const width = state.view === "notes" ? "max-w-5xl" : state.view === "study" && state.study.sub === "today" ? "max-w-6xl" : "max-w-3xl";
  const row = $("subnavRow");
  row.classList.remove("max-w-3xl", "max-w-5xl", "max-w-6xl");
  row.classList.add(width);
}

/** From now on, moving around adds to the browser's history (so Back works); before, it only replaces the address. */
export function markReady() { ready = true; }

/** Work out which tab and sub-screen is showing, put it in the address bar, and redraw the header. */
export function syncPlace() {
  const p = placeOf(state.view, state.study.sub);
  if (p.tab === "library" && state.course === "unsorted") p.sub = "inbox";
  state.place = p;
  lastSub[p.tab] = p.sub;
  const h = hashFor(p);
  if (location.hash !== h) history[ready ? "pushState" : "replaceState"](null, "", h);
  renderHeader();
}

/** Open a tab (its last-used sub-screen unless one is given). */
export async function goTo(tabId, sub) {
  const tab = TABS.find((t) => t.id === tabId) ?? TABS[0];
  const want = tab.subs.some((s) => s.id === sub) ? sub : lastSub[tab.id] ?? tab.subs[0].id;
  const v = viewFor(tab.id, want);
  if (v.course && state.course !== v.course) {
    if (state.course !== "unsorted") state.beforeInbox = state.course;
    await selectCourse(v.course, { keepRuns: true });
  } else if (!v.course && state.course === "unsorted") {
    // leaving the Inbox brings back the class you had before it
    await selectCourse(state.beforeInbox ?? "all", { keepRuns: true });
  }
  if (v.view === "study" && state.view === "study") {
    if (state.study.sub !== v.studySub) { state.study.sub = v.studySub; renderStudy(); loadStudyToday(); }
    syncPlace();
  } else {
    if (v.view === "study") state.study.sub = v.studySub;
    setView(v.view);
  }
  ready = true;
}

export async function refreshState() {
  const [r, exams] = await Promise.all([
    fetch("/api/state").then((r) => r.json()),
    fetch("/api/study/exams?course=all").then((r) => (r.ok ? r.json() : [])).catch(() => []),
  ]);
  state.exams = exams;
  Object.assign(state, { courses: r.courses, profiles: r.profiles, editable: r.editable, total: r.total, source: r.source, demo: r.demo, streak: r.streak, aiPaused: r.aiPaused });
  $("demo").checked = state.demo;
  renderSidebar(); renderHeader(); renderStreak(); renderAi();
}

/** Suggested classes for Inbox notes, by file name. Only loaded while the Inbox is open. */
export const INBOX = { suggestions: new Map() };

export async function loadNotes() {
  state.notes = await fetch(`/api/notes?course=${encodeURIComponent(state.course)}`).then((r) => (r.ok ? r.json() : []));
  INBOX.suggestions = new Map();
  if (state.course === "unsorted" && state.source === "notes") {
    const list = await fetch("/api/notes/suggestions").then((r) => (r.ok ? r.json() : []));
    INBOX.suggestions = new Map(list.filter((x) => x.suggestion).map((x) => [x.file, x.suggestion]));
  }
  if (state.view === "notes") renderNotes();
}

// ---- views ----
export function setView(v) {
  state.view = v;
  for (const [name, el] of [["chat", $("chatView")], ["notes", $("notesView")], ["study", $("studyView")]]) {
    el.classList.toggle("hidden", v !== name);
    el.classList.toggle("flex", v === name);
  }
  syncPlace();
  refreshSourceLayout();
  if (v === "notes") { renderNotes(); $("notesSearch").focus(); }
  else if (v === "study") {
    // Moving around never ends a run: a card session or quiz in progress waits until you come back (only Exit ends it).
    // A finished run's summary is put away, so coming back shows the screen's home.
    const st = state.study;
    if (st.mode === "done") st.mode = "home";
    if (st.quiz.mode === "done") st.quiz.mode = "home";
    const playingHere = (st.sub === "cards" && st.mode === "play") || (st.sub === "quiz" && st.quiz.mode === "play") || (typeof studyMoreBusy === "function" && studyMoreBusy());
    renderStudy();
    if (!playingHere) loadStudyToday();
  }
  else $("q").focus();
}

/** A small label after a title saying what a hand-added source is (Textbook, Syllabus…). Lectures have none. */
const kindBadge = (k) => (k && KIND_LABEL[k] ? ` <span class="ml-1 rounded-md bg-slate-100 px-1.5 py-0.5 align-middle font-mono text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:bg-white/[.07] dark:text-muted">${esc(KIND_LABEL[k])}</span>` : "");

export function noteCard(n) {
  const p = palette(n.course);
  const inbox = n.course === "unsorted";
  const mover = inbox && state.source === "notes"
    ? `<select data-move="${esc(n.id)}" class="mt-3 w-full rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-900 dark:border-sun/40 dark:bg-sun/10 dark:text-sun">
         <option value="">File under a class…</option>${state.courses.filter((c) => !c.archived && c.id !== "unsorted").map((c) => `<option value="${esc(c.id)}">${esc(c.id)} · ${esc(c.name)}</option>`).join("")}</select>`
    : "";
  const sug = inbox ? INBOX.suggestions.get(n.file) : null;
  const suggestion = sug
    ? `<div class="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-brand-50 px-2.5 py-2 text-xs dark:bg-brand-500/10"><span class="min-w-0 flex-1 font-semibold text-brand-800 dark:text-brand-200">${sug.confidence === "likely" ? "Looks like" : "Maybe"} <b>${esc(courseName(sug.course))}</b></span><button data-file-to="${esc(n.id)}|${esc(sug.course)}" class="min-h-9 rounded-lg bg-brand-600 px-3 font-extrabold text-white hover:bg-brand-700">File it</button></div>`
    : "";
  return `<div class="sd-row fade-in flex-wrap !items-start">
    <button data-open="${esc(n.id)}" class="flex min-w-0 flex-1 items-start gap-3.5 text-left">
      <span class="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-brand-600 dark:bg-white/[.06] dark:text-brand-300">${icon(n.source === "pdf" || n.source === "text" ? "notes" : n.source === "image" ? "upload" : "study", "h-4 w-4")}</span>
      <span class="min-w-0 flex-1">
        <span class="block truncate font-semibold">${esc(n.title)}${kindBadge(n.kind)}</span>
        <span class="mt-0.5 block line-clamp-2 text-[13px] leading-relaxed text-slate-500 dark:text-muted">${esc(n.snippet)}</span>
      </span>
      <span class="shrink-0 text-right"><span class="block font-mono text-[11px] uppercase text-slate-400 dark:text-muted">${esc(fmtDate(n.date))}</span><span class="block font-mono text-[10.5px] ${p.text}">${esc(n.course === "unsorted" ? "INBOX" : n.course)}</span></span>
    </button>${suggestion || mover ? `<div class="w-full pl-12">${suggestion}${mover}</div>` : ""}</div>`;
}

// Search: two or more letters ask the server's full-text index (ranked, word forms, matching passage marked);
// shorter input just filters the cards on screen.
const NS = { seq: 0, timer: null };
const marked = (snippet) => esc(snippet).replace(/\u0002/g, '<mark class="rounded bg-sun/50 px-0.5 text-inherit dark:bg-sun/30">').replace(/\u0003/g, "</mark>");
const plainSnippet = (snippet) => snippet.replace(/[\u0002\u0003]/g, "").replace(/^…|…$/g, "").trim();

function searchCard(h) {
  const p = palette(h.course);
  return `<div class="sd-row fade-in !items-start">
    <button data-open="${esc(h.id)}" class="flex min-w-0 flex-1 items-start gap-3.5 text-left">
      <span class="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-brand-600 dark:bg-white/[.06] dark:text-brand-300">${icon("study", "h-4 w-4")}</span>
      <span class="min-w-0 flex-1">
        <span class="block truncate font-semibold">${esc(h.title)}${kindBadge(state.notes.find((n) => n.id === h.id)?.kind)}</span>
        <span class="mt-0.5 block line-clamp-3 text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">${marked(h.snippet)}</span>
      </span>
      <span class="shrink-0 text-right"><span class="block font-mono text-[11px] uppercase text-slate-400 dark:text-muted">${esc(fmtDate(h.date))}</span><span class="block font-mono text-[10.5px] ${p.text}">${esc(h.course === "unsorted" ? "INBOX" : h.course)}</span></span>
    </button></div>`;
}

async function runSearch(q) {
  const seq = ++NS.seq;
  const r = await fetch(`/api/notes/search?course=${encodeURIComponent(state.course)}&q=${encodeURIComponent(q)}`).then((x) => x.json()).catch(() => null);
  if (seq !== NS.seq || $("notesSearch").value.trim() !== q) return; // a newer search is on its way
  const hits = r?.hits ?? [];
  $("notesGrid").innerHTML = hits.length
    ? `<div class="col-span-full text-xs font-semibold text-slate-500 dark:text-slate-400" role="status">${hits.length} note${hits.length === 1 ? "" : "s"} match, best first</div>${hits.map(searchCard).join("")}`
    : `<div class="col-span-full mx-auto mt-10 max-w-sm text-center text-sm text-slate-500" role="status"><div class="grid place-items-center text-slate-400">${icon("search", "h-10 w-10")}</div><p class="mt-3 font-semibold">No notes match that search.</p></div>`;
}

/** The class chips above the notes list: All, each class, and the Inbox when it has notes. */
function renderLibChips() {
  hooks.sourceTargets?.();
  const inbox = courseOf("unsorted");
  const chips = [["all", "All"], ...visibleCourses().map((c) => [c.id, c.id]), ...(inbox && inbox.count > 0 ? [["unsorted", `Inbox · ${inbox.count}`]] : [])];
  $("libChips").innerHTML = chips.map(([id, label]) => `<button data-lib-course="${esc(id)}" aria-pressed="${state.course === id}" class="min-h-9 rounded-full px-3 font-mono text-[11px] transition ${state.course === id ? "bg-brand-600 text-white" : "text-slate-500 ring-1 ring-slate-200 hover:text-slate-800 dark:text-muted dark:ring-white/10 dark:hover:text-slate-200"}">${esc(label)}</button>`).join("");
}

export function renderNotes() {
  renderLibChips();
  const raw = $("notesSearch").value.trim();
  clearTimeout(NS.timer);
  if (raw.length >= 2) { NS.timer = setTimeout(() => runSearch(raw), 180); return; }
  NS.seq++;
  const q = raw.toLowerCase();
  const list = q ? state.notes.filter((n) => `${n.title} ${n.snippet} ${n.course}`.toLowerCase().includes(q)) : state.notes;
  const likely = state.course === "unsorted" ? list.filter((n) => INBOX.suggestions.get(n.file)?.confidence === "likely") : [];
  const bulk = likely.length > 1
    ? `<div class="col-span-full flex flex-wrap items-center gap-3 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200/70 dark:bg-ink-800 dark:ring-ink-600"><span class="min-w-0 flex-1 text-sm font-semibold">${likely.length} notes clearly look like one of your classes. Suggestions come from matching words with each class's notes, so check them.</span><button data-file-all class="min-h-10 rounded-xl bg-brand-600 px-4 text-sm font-extrabold text-white hover:bg-brand-700">Review and file ${likely.length}</button></div>`
    : "";
  $("notesGrid").innerHTML = list.length
    ? bulk + list.map(noteCard).join("")
    : `<div class="col-span-full mx-auto mt-10 max-w-sm text-center text-sm text-slate-500"><div class="text-4xl">${q ? icon("search", "h-10 w-10") : icon("inbox", "h-10 w-10")}</div><p class="mt-3 font-semibold">${q ? "No notes match that search." : "No notes in here yet."}</p>${q ? "" : '<p class="mt-1">Connect Granola in the class menu (top right) and your classes fill up automatically.</p>'}</div>`;
}

export async function selectCourse(id, { keepView = true, keepRuns = false } = {}) {
  state.course = id;
  $("notesSearch").value = "";
  // Choosing another class ends a run in progress (it belonged to the old class); a visit to the Inbox doesn't.
  if (!keepRuns) {
    state.study.mode = "home";
    state.study.quiz.mode = "home";
  }
  state.study.quiz.home = null;
  await Promise.all([refreshState(), loadNotes(), loadStudyToday()]);
  const history = await fetch(`/api/chats/${encodeURIComponent(id)}`).then((r) => r.json());
  $("messages").innerHTML = "";
  if (!history.length) emptyState();
  history.forEach((m) => $("messages").appendChild(messageEl(m)));
  renderTryRow(!history.length);
  if (!keepView) setView("chat"); else setView(state.view);
  scrollDown();
}

export function setBusy(b) {
  state.busy = b;
  $("send").disabled = b;
  $("sendLabel").innerHTML = b ? '<span class="dots"><span></span><span></span><span></span></span>' : "Ask";
}

export async function readSse(res, onEvent) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const chunk = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const ev = chunk.match(/^event: (\w+)/)?.[1];
      const m = chunk.match(/\ndata: (.*)$/s);
      onEvent(ev, m ? JSON.parse(m[1]) : null);
    }
  }
}

export async function ask(question) {
  if (state.busy) return;
  if (state.view !== "chat") setView("chat");
  setBusy(true);
  $("messages").querySelector(".empty")?.remove();
  renderTryRow(false);
  const useGeneral = $("general").checked;
  $("messages").appendChild(messageEl({ role: "user", text: question, useGeneral }));
  const msg = { role: "assistant", text: "" };
  const el = messageEl(msg);
  $("messages").appendChild(el);
  scrollDown();

  try {
    const res = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ course: state.course, question, useGeneral }) });
    if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({}))).error || `Server error (${res.status})`);
    await readSse(res, (ev, data) => {
      if (ev === "meta") Object.assign(msg, data);
      if (ev === "delta") msg.text += data;
      if (ev === "done") Object.assign(msg, { text: data.text, citations: data.citations });
      if (ev === "error") Object.assign(msg, { text: data.message, error: true });
      updateAssistant(el, msg, ev === "delta" || ev === "meta");
      scrollDown();
    });
  } catch (e) {
    Object.assign(msg, { error: true, text: /fetch|network/i.test(e.message) ? "Can't reach the StudyDeck server. Is it still running?" : e.message });
  }
  updateAssistant(el, msg, false);
  setBusy(false);
  refreshState();
  refreshAi();
  $("q").focus();
}