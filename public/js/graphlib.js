// ---- Learn › Graphs: the exam's graphs, drawn by code from each template (src/study/graphlib), one page each ----
// A list of the class's graphs; a page with the graph, short facts (linked to a note only when one really matches),
// each change shown as before → after, and "Looks like class?". Nothing here is AI-made.
import { $, S, api, btnGhost, btnPrimary, courseName, esc, fmtDate, loadingHtml, panelCls, plural, state } from "./core.js";
import { dataToSvg, figureSvg, pointerToData } from "./graph.js";

export const GR = { mode: "list", course: null, list: null, page: null, shock: null, period: 0, msg: "", error: "", busy: false, drill: null, comment: "" };

const fmt = (v) => String(Number(Number(v).toPrecision(4)));
const body = () => $("studyBody");
const showing = () => state.view === "study" && S.sub === "graphs";

export async function loadGraphs() {
  if (GR.course !== state.course) Object.assign(GR, { mode: "list", course: state.course, page: null, shock: null, list: null, msg: "", error: "" });
  const r = await api(`/api/graphs?course=${encodeURIComponent(state.course)}`);
  GR.list = r.ok ? r.data.graphs : [];
  GR.error = r.ok ? "" : r.data.error || "Couldn't load the graphs.";
  if (showing() && GR.mode === "list") renderGraphs();
}

export function renderGraphs() {
  if (GR.mode === "drill") return renderDrill();
  if (GR.mode === "page") return renderGraphPage();
  if (GR.list === null) { body().innerHTML = loadingHtml; return; }
  const rows = GR.list.map((g) => {
    const badge = g.labelsUnconfirmed && g.stats.confirmed !== "yes" ? '<span class="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-extrabold text-amber-700 dark:bg-amber-500/15 dark:text-sun">Labels not confirmed yet</span>' : "";
    const last = g.stats.tries ? `${g.stats.right} of ${plural(g.stats.tries, "try", "tries")} right` : "Not drilled yet";
    return `<button data-graph="${esc(g.id)}" data-graph-course="${esc(g.course)}" class="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-ink-700">
      <span class="min-w-0 flex-1"><span class="block text-sm font-extrabold">${esc(g.title)}</span><span class="text-xs font-semibold text-slate-500 dark:text-slate-400">${esc(last)}</span></span>${badge}</button>`;
  }).join("");
  const empty = `<div class="p-4 text-sm font-semibold text-slate-500 dark:text-slate-400">No graph library for this class yet. The Macro final's graphs are built first; pick Macroeconomics to use them.</div>`;
  body().innerHTML = `<div class="space-y-5 fade-in">
    <div class="sd-hero">
      <div class="sd-kicker">Graphs · ${esc(courseName(state.course))}</div>
      <h2 class="mt-2 text-3xl font-extrabold tracking-tight">Every graph the exam asks for.</h2>
      <p class="mt-2 max-w-xl text-sm font-semibold opacity-90">Each graph is drawn by the app from its equations, not by AI. Open one to see how it moves, then drill it: label it, shift it, explain it.</p></div>
    <div class="${panelCls}">${GR.error ? `<div class="p-4 text-sm font-semibold text-red-600 dark:text-red-400">${esc(GR.error)}</div>` : GR.list.length ? rows : empty}</div></div>`;
}

export async function openGraph(id, course) {
  Object.assign(GR, { mode: "page", page: null, shock: null, period: 0, msg: "", error: "", comment: "" });
  body().innerHTML = loadingHtml;
  const r = await api(`/api/graphs/${encodeURIComponent(id)}?course=${encodeURIComponent(course)}`);
  if (!r.ok) { GR.mode = "list"; GR.error = r.data.error || "Couldn't open that graph."; return renderGraphs(); }
  GR.page = r.data;
  if (showing()) renderGraphPage();
}

async function pickShock(shockId) {
  const p = GR.page;
  if (!p) return;
  GR.busy = true;
  const r = await api(`/api/graphs/${encodeURIComponent(p.id)}/shock/${encodeURIComponent(shockId)}?course=${encodeURIComponent(p.course)}`);
  GR.busy = false;
  GR.shock = r.ok ? { id: shockId, ...r.data } : null;
  GR.period = 0;
  GR.msg = r.ok ? "" : r.data.error || "Couldn't show that change.";
  if (showing()) renderGraphPage();
}

async function confirmGraph(verdict) {
  const p = GR.page;
  const comment = verdict === "no" ? ($("graphComment")?.value || "").trim() : undefined;
  const r = await api(`/api/graphs/${encodeURIComponent(p.id)}/confirm`, "POST", { course: p.course, verdict, comment });
  if (r.ok) { p.confirmed = verdict; GR.comment = ""; }
  GR.msg = r.ok ? (verdict === "yes" ? "Marked as looking like class." : "Noted: not quite like class. Say what's different in the box so it can be fixed.") : r.data.error || "Couldn't save that.";
  renderGraphPage();
}

/** The period-by-period path of dynamic AD-AS, as rings on the impact graph up to the period being shown. */
function periodsHtml(s) {
  const n = s.periods.length;
  const cur = s.periods[GR.period];
  const marks = s.periods.slice(0, GR.period + 1).map((q, i) => ({ x: q.Y, y: q.pi, label: String(i + 1), tone: i === GR.period ? "you" : "answer" }));
  return `${figureSvg(s.after, `Period ${GR.period + 1}: output and inflation after the shock. Rings mark periods 1 to ${GR.period + 1}.`, { marks })}
    <div class="flex flex-wrap items-center gap-3 text-sm font-semibold">
      <span class="font-extrabold">Period ${GR.period + 1} of ${n}</span>
      <span>Output ${esc(fmt(cur.Y))} · Inflation ${esc(fmt(cur.pi))}% · Real rate ${esc(fmt(cur.r))}%</span>
      <span class="ml-auto flex gap-2"><button data-period-prev class="${btnGhost}" ${GR.period === 0 ? "disabled" : ""}>← Back</button><button data-period-next class="${btnPrimary}" ${GR.period >= n - 1 ? "disabled" : ""}>Next →</button></span></div>`;
}

export function renderGraphPage() {
  const p = GR.page;
  if (!p) { body().innerHTML = loadingHtml; return; }
  const s = GR.shock;
  const facts = p.facts.map((f) => `<li data-fact class="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-ink-700/60">
      <div class="text-sm font-semibold">${esc(f.text)}</div>
      ${f.source
        ? `<div class="mt-1 text-xs text-slate-500 dark:text-slate-400"><b>From your notes:</b> ${esc(f.source.title)}, ${esc(fmtDate(f.source.date))} · “${esc(f.source.snippet)}”</div>`
        : '<div class="mt-1 text-xs font-semibold text-slate-400">Not found in your notes</div>'}</li>`).join("");
  const shocks = p.shocks.map((x) => `<button data-shock="${esc(x.id)}" class="rounded-full px-3 py-1.5 text-xs font-extrabold transition ${s?.id === x.id ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-ink-700 dark:text-slate-300"}" ${GR.busy ? "disabled" : ""}>${esc(x.label)}</button>`).join("");
  const figure = !s
    ? figureSvg(p.figure, `${p.title}, drawn from its equations.`)
    : s.periods
      ? `<p class="text-sm font-semibold">${esc(s.scenario)}</p>${periodsHtml(s)}`
      : `<p class="text-sm font-semibold">${esc(s.scenario)}</p><div class="fade-in">${figureSvg(s.after, `${s.label}: the moved curve is dashed, the old one solid; E′ is the new equilibrium.`, { marks: s.newPoint ? [{ ...s.newPoint, label: "E′", tone: "answer" }] : [] })}</div>`;
  const confirmed = p.confirmed === "yes" ? "You said this looks like class." : p.confirmed === "no" ? "You said this isn't quite like class." : "";
  body().innerHTML = `<div class="space-y-5 fade-in">
    <button data-graphs-back class="text-sm font-bold text-brand-600 dark:text-brand-300">← All graphs</button>
    <div class="${panelCls}">
      <div class="sd-kicker">${esc(courseName(p.course))}${p.labelsUnconfirmed && p.confirmed !== "yes" ? " · Labels not confirmed yet" : ""}</div>
      <h2 class="mt-1 text-2xl font-extrabold tracking-tight">${esc(p.title)}</h2>
      ${figure}
      <button data-drill-start class="${btnPrimary} mt-3">Drill this graph →</button>
      <div class="mt-4"><div class="mb-2 sd-kicker">Show a change</div><div class="flex flex-wrap gap-2">${shocks}${s ? `<button data-shock-clear class="rounded-full px-3 py-1.5 text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-ink-700">Back to the plain graph</button>` : ""}</div></div>
    </div>
    <div class="${panelCls}"><div class="mb-2 sd-kicker">What to know</div><ul class="space-y-2">${facts}</ul></div>
    <div class="${panelCls}">
      <div class="mb-1 sd-kicker">Looks like class?</div>
      <p class="text-xs font-medium text-slate-500 dark:text-slate-400">Compare it with how your professor drew it: same axes, same curve names. ${esc(confirmed)}</p>
      <div class="mt-3 flex flex-wrap gap-2"><button data-confirm="yes" class="${btnPrimary}">Yes, looks like class</button><button data-confirm="no" class="${btnGhost}">Not quite</button></div>
      <textarea id="graphComment" rows="2" maxlength="500" placeholder="What's different? (optional, e.g. “my professor writes δk”)" class="mt-3 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-ink-600 dark:bg-ink-800">${esc(GR.comment)}</textarea>
      ${GR.msg ? `<div role="status" class="mt-2 text-sm font-semibold">${esc(GR.msg)}</div>` : ""}
    </div></div>`;
}

// ---- the drill: label it, shift it, explain it ----
export const drillBusy = () => GR.mode === "drill" && !!GR.drill && GR.drill.step !== "label";
const SLOT_NAME = { "x-axis": "Horizontal axis", "y-axis": "Vertical axis" };
const slotName = (s, i) => SLOT_NAME[s.kind] || `Curve ${i - 1}`;
const slotTag = (s, i) => (s.kind === "x-axis" ? "X" : s.kind === "y-axis" ? "Y" : String(i - 1));

/** Open a graph's page and start a drill on it (Today's plan uses this). */
export async function drillGraph(id, course, stillWanted = () => true) {
  GR.course = state.course;
  await openGraph(id, course);
  if (!stillWanted() || GR.mode !== "page" || !GR.page) return;
  return startDrill();
}

async function startDrill() {
  const p = GR.page;
  GR.mode = "drill";
  GR.drill = { graphId: p.id, course: p.course, title: p.title, q: null, step: "label", placed: {}, picked: null, labels: null, dot: null, shift: null, answer: "", grade: null, msg: "", busy: true };
  renderDrill();
  const r = await api(`/api/graphs/${encodeURIComponent(p.id)}/drill`, "POST", { course: p.course });
  const d = GR.drill;
  d.busy = false;
  if (!r.ok) { d.msg = r.data.error || "Couldn't start a drill."; return renderDrill(); }
  d.q = r.data;
  d.dot = { ...r.data.figure.points[0] };
  if (showing()) renderDrill();
}

/** The drill's figure, with each axis and curve showing what's been placed there (or its slot tag until then). */
function drillFigure(d, right) {
  const f = d.q.figure;
  const shown = (s, i) => (right ? right[s.id] : d.placed[s.id]) || slotTag(s, i);
  const x = d.q.slots.findIndex((s) => s.kind === "x-axis"), y = d.q.slots.findIndex((s) => s.kind === "y-axis");
  return {
    ...f,
    x: { ...f.x, label: shown(d.q.slots[x], x) },
    y: { ...f.y, label: shown(d.q.slots[y], y) },
    curves: f.curves.map((c, j) => { const i = d.q.slots.findIndex((s) => s.id === `c${j}`); return { ...c, label: shown(d.q.slots[i], i) }; }),
  };
}

function labelStepHtml(d) {
  const res = d.labels ? Object.fromEntries(d.labels.slots.map((s) => [s.id, s])) : null;
  const chips = d.q.options.map((o) => `<button data-chip="${esc(o)}" draggable="true" aria-pressed="${d.picked === o}" class="rounded-full px-3 py-1.5 text-xs font-extrabold transition ${d.picked === o ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-ink-700 dark:text-slate-200"}" ${res ? "disabled" : ""}>${esc(o)}</button>`).join("");
  const slots = d.q.slots.map((s, i) => {
    const r = res?.[s.id];
    const tone = r ? (r.ok ? "ring-2 ring-emerald-500" : "ring-2 ring-red-500") : d.picked ? "ring-2 ring-brand-300 dark:ring-brand-500/50" : "ring-1 ring-slate-200 dark:ring-ink-600";
    const after = r ? (r.ok ? '<span class="text-xs font-extrabold text-emerald-600 dark:text-emerald-300">Right</span>' : `<span class="text-xs font-extrabold text-red-600 dark:text-red-400">It's ${esc(r.right)}</span>`) : "";
    return `<button data-slot="${esc(s.id)}" ${r ? `data-slot-result="${r.ok ? "right" : "wrong"}"` : ""} class="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left ${tone}" ${res ? "disabled" : ""}>
      <span class="w-6 shrink-0 text-center font-mono text-xs font-extrabold text-slate-400">${esc(slotTag(s, i))}</span><span class="w-28 shrink-0 text-xs font-bold text-slate-500 dark:text-slate-400">${esc(slotName(s, i))}</span>
      <span class="min-w-0 flex-1 truncate text-sm font-extrabold">${esc(d.placed[s.id] || "—")}</span>${after}</button>`;
  }).join("");
  const right = res && Object.fromEntries(d.labels.slots.map((s) => [s.id, s.right]));
  return `${figureSvg(drillFigure(d, right), "Every label is hidden. X and Y mark the axes; the numbers mark the curves.")}
    <p class="text-sm font-semibold">${res ? (d.labels.correct ? "All labels right." : "Some labels are wrong: each right label is shown.") : "Tap a label, then tap where it goes (or drag it there)."}</p>
    <div class="mt-3 flex flex-wrap gap-2">${chips}</div>
    <div class="mt-3 space-y-2">${slots}</div>
    ${res ? `<button id="drillToShift" class="${btnPrimary} mt-4">Next: show the change →</button>` : `<button id="drillCheckLabels" class="${btnPrimary} mt-4" ${d.busy ? "disabled" : ""}>Check labels</button>`}`;
}

function shiftStepHtml(d) {
  const right = Object.fromEntries(d.labels.slots.map((s) => [s.id, s.right]));
  const fig = drillFigure(d, right);
  const s = d.shift;
  const figure = s
    ? figureSvg(s.after, s.correct ? "The new equilibrium, drawn from the equations." : "Where you put it, and where the new equilibrium really is.", { marks: [{ ...d.dot, label: "You", tone: "you" }, { ...s.target, label: "New equilibrium", tone: "answer" }] })
    : figureSvg(fig, "Drag the dot (or use the arrow keys) to where the new equilibrium will be.", { drag: d.dot });
  return `<p class="text-sm font-extrabold">${esc(d.q.scenario)}</p>${figure}
    ${s ? `<p role="status" class="text-sm font-semibold">${esc(s.message)}</p><button id="drillToExplain" class="${btnPrimary} mt-3">Next: explain it →</button>`
        : `<button id="drillCheckShift" class="${btnPrimary} mt-2" ${d.busy ? "disabled" : ""}>Check</button>`}`;
}

function explainStepHtml(d) {
  const g = d.grade;
  const points = g ? g.points.map((p) => `<li data-point class="rounded-xl px-3 py-2 text-sm ${p.met ? "bg-emerald-50 dark:bg-emerald-500/10" : "bg-red-50 dark:bg-red-500/10"}">
      <b>${p.met ? "Met" : "Missed"}:</b> ${esc(p.text)}${p.met && p.evidence ? `<div class="mt-1 text-xs text-slate-600 dark:text-slate-300">You wrote: “${esc(p.evidence)}”</div>` : ""}${p.note ? `<div class="mt-1 text-xs text-slate-500">${esc(p.note)}</div>` : ""}</li>`).join("") : "";
  return `<p class="text-sm font-extrabold">${esc(d.q.scenario)}</p>
    <label for="drillAnswer" class="mt-2 block text-sm font-semibold">Two or three sentences: what changed, which curve moved and which way, and what happens to the equilibrium.</label>
    <textarea id="drillAnswer" rows="4" maxlength="2000" class="mt-2 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-ink-600 dark:bg-ink-800" ${g ? "readonly" : ""}>${esc(d.answer)}</textarea>
    ${g ? `<div class="mt-3 text-lg font-extrabold">${g.earned} of ${g.max} points</div><ul class="mt-2 space-y-2">${points}</ul>${g.remark ? `<p class="mt-2 text-sm text-slate-600 dark:text-slate-300">${esc(g.remark)}</p>` : ""}`
        : `<button id="drillExplain" class="${btnPrimary} mt-2" ${d.busy ? "disabled" : ""}>${d.busy ? "Grading…" : "Grade my explanation"}</button>`}
    ${d.msg ? `<div role="status" class="mt-3 text-sm font-semibold text-red-600 dark:text-red-400">${esc(d.msg)}</div>` : ""}
    <button id="drillNext" class="${btnGhost} mt-4">Next question →</button>`;
}

export function renderDrill() {
  const d = GR.drill;
  if (!d) return;
  const step = { label: 1, shift: 2, explain: 3 }[d.step];
  const inner = !d.q ? (d.msg ? `<p class="text-sm font-semibold text-red-600 dark:text-red-400">${esc(d.msg)}</p>` : loadingHtml)
    : d.step === "label" ? labelStepHtml(d) : d.step === "shift" ? shiftStepHtml(d) : explainStepHtml(d);
  body().innerHTML = `<div class="space-y-5 fade-in">
    <button data-drill-exit class="text-sm font-bold text-brand-600 dark:text-brand-300">← ${esc(d.title)}</button>
    <div class="${panelCls}">
      <div class="sd-kicker">Drill · Step ${step} of 3: ${["Label it", "Shift it", "Explain it"][step - 1]}</div>
      <h2 class="mt-1 text-2xl font-extrabold tracking-tight">${esc(d.title)}</h2>
      ${inner}${d.msg && d.step !== "explain" && d.q ? `<div role="status" class="mt-3 text-sm font-semibold text-red-600 dark:text-red-400">${esc(d.msg)}</div>` : ""}</div></div>`;
}

function place(slotId, label) {
  const d = GR.drill;
  if (!d || d.labels || !label) return;
  for (const [k, v] of Object.entries(d.placed)) if (v === label) delete d.placed[k];
  d.placed[slotId] = label;
  d.picked = null;
  renderDrill();
  document.querySelector(`[data-slot="${CSS.escape(slotId)}"]`)?.focus();
}

const answerOf = (d) => ({ course: d.course, shockId: d.q.shockId, params: d.q.params });
async function checkLabels() {
  const d = GR.drill;
  d.busy = true;
  const r = await api(`/api/graphs/${encodeURIComponent(d.graphId)}/drill/label`, "POST", { ...answerOf(d), placed: d.placed });
  d.busy = false;
  if (r.ok) { d.labels = r.data; d.msg = ""; } else d.msg = r.data.error || "Couldn't check the labels.";
  renderDrill();
}
async function checkShift() {
  const d = GR.drill;
  d.busy = true;
  const r = await api(`/api/graphs/${encodeURIComponent(d.graphId)}/drill/shift`, "POST", { ...answerOf(d), point: d.dot });
  d.busy = false;
  if (r.ok) { d.shift = r.data; d.msg = ""; } else d.msg = r.data.error || "Couldn't check that.";
  renderDrill();
}
async function gradeExplanation() {
  const d = GR.drill;
  d.answer = ($("drillAnswer")?.value || "").trim();
  if (!d.answer) { d.msg = "Write two or three sentences first."; return renderDrill(); }
  d.busy = true;
  d.msg = "";
  renderDrill();
  const r = await api(`/api/graphs/${encodeURIComponent(d.graphId)}/drill/explain`, "POST", { ...answerOf(d), answer: d.answer });
  d.busy = false;
  if (r.ok) d.grade = r.data; else d.msg = r.data.error || "Your explanation couldn't be graded this time, so nothing was recorded.";
  if (GR.drill === d && showing()) renderDrill();
}

function moveDot(p) {
  const d = GR.drill;
  const dot = document.getElementById("dragDot");
  if (!d || !dot) return;
  d.dot = p;
  const { cx, cy } = dataToSvg(d.q.figure, p);
  dot.setAttribute("transform", `translate(${cx.toFixed(1)} ${cy.toFixed(1)})`);
  dot.setAttribute("aria-valuetext", `${fmt(p.x)}, ${fmt(p.y)}`);
}
const dragging = () => showing() && GR.mode === "drill" && GR.drill?.step === "shift" && !GR.drill.shift;

function initDrillInput() {
  let drag = null;
  document.addEventListener("pointerdown", (e) => {
    const svg = e.target.closest?.("[data-drag-graph]");
    if (!svg || !dragging()) return;
    e.preventDefault();
    drag = { svg, id: e.pointerId };
    svg.setPointerCapture?.(e.pointerId);
    moveDot(pointerToData(svg, e.clientX, e.clientY));
  });
  document.addEventListener("pointermove", (e) => { if (drag && e.pointerId === drag.id) moveDot(pointerToData(drag.svg, e.clientX, e.clientY)); });
  const stop = (e) => { if (drag && e.pointerId === drag.id) { drag.svg.releasePointerCapture?.(e.pointerId); drag = null; } };
  document.addEventListener("pointerup", stop);
  document.addEventListener("pointercancel", stop);
  document.addEventListener("keydown", (e) => {
    if (e.target?.id !== "dragDot" || !dragging()) return;
    if (e.key === "Enter") { e.preventDefault(); return checkShift(); }
    const f = GR.drill.q.figure, step = e.shiftKey ? 0.05 : 0.01;
    const dx = { ArrowRight: 1, ArrowLeft: -1 }[e.key] ?? 0, dy = { ArrowUp: 1, ArrowDown: -1 }[e.key] ?? 0;
    if (!dx && !dy) return;
    e.preventDefault();
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const p = GR.drill.dot;
    moveDot({ x: clamp(p.x + dx * step * (f.x.max - f.x.min), f.x.min, f.x.max), y: clamp(p.y + dy * step * (f.y.max - f.y.min), f.y.min, f.y.max) });
  }, true);
  // Dragging a label chip onto a slot works too (taps are the way on a phone).
  document.addEventListener("dragstart", (e) => { const c = e.target.closest?.("[data-chip]"); if (c && showing()) e.dataTransfer?.setData("text/plain", c.dataset.chip); });
  document.addEventListener("dragover", (e) => { if (showing() && e.target.closest?.("[data-slot]")) e.preventDefault(); });
  document.addEventListener("drop", (e) => {
    const s = e.target.closest?.("[data-slot]");
    if (!s || !showing()) return;
    e.preventDefault();
    place(s.dataset.slot, e.dataTransfer?.getData("text/plain"));
  });
}

export function init() {
  initDrillInput();
  // What you type is kept as you type, so a redraw (leaving the screen and coming back) never loses it.
  document.addEventListener("input", (e) => {
    if (e.target?.id === "drillAnswer" && GR.drill) GR.drill.answer = e.target.value;
    if (e.target?.id === "graphComment") GR.comment = e.target.value;
  });
  document.addEventListener("click", (e) => {
    if (!showing()) return;
    const hit = (sel) => e.target.closest?.(sel);
    const g = hit("[data-graph]"); if (g) return openGraph(g.dataset.graph, g.dataset.graphCourse);
    if (hit("[data-graphs-back]")) { Object.assign(GR, { mode: "list", page: null, shock: null, msg: "" }); renderGraphs(); return loadGraphs(); }
    const sh = hit("[data-shock]"); if (sh) return pickShock(sh.dataset.shock);
    if (hit("[data-shock-clear]")) { GR.shock = null; return renderGraphPage(); }
    if (hit("[data-period-next]")) { GR.period = Math.min(GR.period + 1, (GR.shock?.periods?.length ?? 1) - 1); return renderGraphPage(); }
    if (hit("[data-period-prev]")) { GR.period = Math.max(GR.period - 1, 0); return renderGraphPage(); }
    const c = hit("[data-confirm]"); if (c) return confirmGraph(c.dataset.confirm);
    if (hit("[data-drill-start]")) return startDrill();
    const d = GR.drill;
    if (hit("[data-drill-exit]")) { GR.mode = "page"; GR.drill = null; return renderGraphPage(); }
    if (!d || GR.mode !== "drill") return;
    const chip = hit("[data-chip]"); if (chip) { d.picked = d.picked === chip.dataset.chip ? null : chip.dataset.chip; return renderDrill(); }
    const slot = hit("[data-slot]"); if (slot) { if (d.picked) return place(slot.dataset.slot, d.picked); if (d.placed[slot.dataset.slot]) { delete d.placed[slot.dataset.slot]; return renderDrill(); } return; }
    if (hit("#drillCheckLabels")) return checkLabels();
    if (hit("#drillToShift")) { d.step = "shift"; return renderDrill(); }
    if (hit("#drillCheckShift")) return checkShift();
    if (hit("#drillToExplain")) { d.step = "explain"; return renderDrill(); }
    if (hit("#drillExplain")) return gradeExplanation();
    if (hit("#drillNext")) return startDrill();
  });
}
