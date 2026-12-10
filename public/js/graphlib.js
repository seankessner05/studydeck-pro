// ---- Learn › Graphs: the exam's graphs, drawn by code from each template (src/study/graphlib), one page each ----
// A list of the class's graphs; a page with the graph, short facts (linked to a note only when one really matches),
// each change shown as before → after, and "Looks like class?". Nothing here is AI-made.
import { $, S, api, btnGhost, btnPrimary, courseName, esc, fmtDate, loadingHtml, panelCls, plural, state } from "./core.js";
import { figureSvg } from "./graph.js";

export const GR = { mode: "list", course: null, list: null, page: null, shock: null, period: 0, msg: "", error: "", busy: false };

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
  Object.assign(GR, { mode: "page", page: null, shock: null, period: 0, msg: "", error: "" });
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
  if (r.ok) p.confirmed = verdict;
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
      : `<p class="text-sm font-semibold">${esc(s.scenario)}</p><div class="fade-in">${figureSvg(s.after, `${s.label}: the moved curve is dashed, the old one solid.`)}</div>`;
  const confirmed = p.confirmed === "yes" ? "You said this looks like class." : p.confirmed === "no" ? "You said this isn't quite like class." : "";
  body().innerHTML = `<div class="space-y-5 fade-in">
    <button data-graphs-back class="text-sm font-bold text-brand-600 dark:text-brand-300">← All graphs</button>
    <div class="${panelCls}">
      <div class="sd-kicker">${esc(courseName(p.course))}${p.labelsUnconfirmed && p.confirmed !== "yes" ? " · Labels not confirmed yet" : ""}</div>
      <h2 class="mt-1 text-2xl font-extrabold tracking-tight">${esc(p.title)}</h2>
      ${figure}
      <div class="mt-3"><div class="mb-2 sd-kicker">Show a change</div><div class="flex flex-wrap gap-2">${shocks}${s ? `<button data-shock-clear class="rounded-full px-3 py-1.5 text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-ink-700">Back to the plain graph</button>` : ""}</div></div>
    </div>
    <div class="${panelCls}"><div class="mb-2 sd-kicker">What to know</div><ul class="space-y-2">${facts}</ul></div>
    <div class="${panelCls}">
      <div class="mb-1 sd-kicker">Looks like class?</div>
      <p class="text-xs font-medium text-slate-500 dark:text-slate-400">Compare it with how your professor drew it: same axes, same curve names. ${esc(confirmed)}</p>
      <div class="mt-3 flex flex-wrap gap-2"><button data-confirm="yes" class="${btnPrimary}">Yes, looks like class</button><button data-confirm="no" class="${btnGhost}">Not quite</button></div>
      <textarea id="graphComment" rows="2" maxlength="500" placeholder="What's different? (optional, e.g. “my professor writes δk”)" class="mt-3 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-ink-600 dark:bg-ink-800"></textarea>
      ${GR.msg ? `<div role="status" class="mt-2 text-sm font-semibold">${esc(GR.msg)}</div>` : ""}
    </div></div>`;
}

export function init() {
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
  });
}
