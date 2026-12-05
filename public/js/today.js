import { icon } from "./icons.js";
// ---- Today: one place to start, across every class ----
// Shows the next exams with readiness and what would raise it, and one Start button that walks today's plan step by
// step. While a run is going, a bar above the study area says which step you're on, with Next and Stop.
import { $, S, api, btnGhost, btnPrimary, esc, fmtNum, palette, panelCls, plural, state, toneOf } from "./core.js";
import { subSwitch } from "./quiz.js";
import { startPlanStep } from "./progress.js";

const RUN_KEY = "today-run";
const MIN_KEY = "today-minutes";
const KIND_ICON = { generate: "sparkles", cards: "cards", quiz: "quiz", problems: "problems", tutor: "tutor", exam: "exam", mistakes: "redo" };
const todayKey = () => new Date().toLocaleDateString("en-CA");

export const TD = { minutes: 45, plan: null, today: null, mistakes: null, loading: false, run: null, summary: null };
try { TD.minutes = Number(localStorage.getItem(MIN_KEY)) || 45; } catch {}

function saveRun() {
  try { TD.run ? localStorage.setItem(RUN_KEY, JSON.stringify(TD.run)) : localStorage.removeItem(RUN_KEY); } catch {}
}
function loadRun() {
  try {
    const r = JSON.parse(localStorage.getItem(RUN_KEY) || "null");
    TD.run = r && r.date === todayKey() ? r : null;
  } catch { TD.run = null; }
}
loadRun();

export async function loadToday() {
  TD.loading = true;
  const [p, t, m] = await Promise.all([api(`/api/study/plan?course=all&minutes=${TD.minutes}`), api("/api/study/today?course=all"), api("/api/study/mistakes?course=all")]);
  const [g, qh, ph, chats] = await Promise.all([api("/api/study/progress?course=all"), api("/api/study/quiz/home?course=all"), api("/api/study/problems/home?course=all"), api("/api/chats/all")]);
  TD.start = {
    notes: state.total || 0,
    asked: chats.ok && Array.isArray(chats.data) && chats.data.some((m) => m.role === "user"),
    made: (t.ok ? t.data.counts.total : 0) + (qh.ok ? qh.data.counts.total : 0) + (ph.ok ? ph.data.counts.total : 0),
    exam: p.ok && p.data.plans.length > 0,
  };
  TD.weak = g.ok ? g.data.weakSpots.slice(0, 3) : [];
  TD.loading = false;
  TD.mistakes = m.ok ? m.data : null;
  TD.plan = p.ok ? p.data : null;
  TD.today = t.ok ? t.data : null;
  if (state.view === "study" && S.sub === "today") renderToday();
}

const confidenceWord = { low: "rough guess", medium: "fair estimate", high: "solid estimate" };

/** Readiness for one exam: a ring with the percentage only when the app has measured it, otherwise just the countdown. */
function examCardHtml(p) {
  const r = p.readiness;
  const pct = Math.round(r.score * 100);
  const when = p.daysLeft === 0 ? "TODAY" : p.daysLeft === 1 ? "TOMORROW" : `${p.daysLeft} DAYS`;
  const measured = r.practiced > 0;
  const ring = measured
    ? `<svg viewBox="0 0 36 36" class="h-14 w-14 shrink-0" aria-hidden="true"><circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" class="text-slate-200 dark:text-white/10" stroke-width="3.5"/><circle cx="18" cy="18" r="15" fill="none" stroke="url(#sdRing)" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="${Math.max(1, (pct / 100) * 94.2).toFixed(1)} 100" transform="rotate(-90 18 18)"/><text x="18" y="22" text-anchor="middle" font-size="10" font-weight="700" fill="currentColor">${pct}%</text></svg>`
    : `<span class="grid h-14 w-14 shrink-0 place-items-center rounded-full ring-2 ring-slate-200 font-mono text-[10px] text-slate-400 dark:ring-white/10 dark:text-muted" aria-hidden="true">${icon("hourglass", "h-5 w-5")}</span>`;
  return `<div data-readiness class="flex items-start gap-4 py-3">
      ${ring}
      <div class="min-w-0 flex-1">
        <div class="font-semibold">${esc(p.exam.name)}</div>
        <div class="sd-kicker">${esc(p.exam.course)} · ${when}</div>
        <div class="mt-1 text-sm text-slate-600 dark:text-slate-300">${measured
          ? `${pct}% ready · ${confidenceWord[r.confidence]} from ${plural(r.answers, "answer")}, ${r.practiced} of ${plural(r.lectures, "lecture")} practiced`
          : r.lectures ? `Not measured yet · none of the ${plural(r.lectures, "lecture")} practiced` : "Not measured yet · no lectures in this exam's dates yet"}</div>
        <p class="mt-1 text-sm text-slate-500 dark:text-muted"><b class="font-semibold text-slate-700 dark:text-slate-200">To raise it:</b> ${esc(p.next)}</p>
      </div>
    </div>`;
}

function stepsHtml(items, run) {
  return `<ol data-plan-steps>${items.map((it, i) => {
    const done = run && run.done.includes(i);
    const current = run ? !done && run.idx === i : i === 0;
    return `<li class="sd-row ${current ? "bg-brand-500/[.06] dark:bg-white/[.03]" : ""}">
        <span class="w-6 shrink-0 font-mono text-xs text-slate-400 dark:text-muted">${String(i + 1).padStart(2, "0")}</span>
        <span class="grid h-6 w-6 shrink-0 place-items-center rounded-full ${done ? "bg-emerald-500 text-white dark:bg-ok dark:text-ink-950" : "ring-[1.6px] ring-slate-300 dark:ring-white/20"}" aria-hidden="true">${done ? icon("check", "h-3.5 w-3.5") : ""}</span>
        <span class="shrink-0 text-brand-500 dark:text-brand-400">${icon(KIND_ICON[it.kind] ?? "", "h-4 w-4")}</span>
        <span class="min-w-0 flex-1"><span class="block text-sm font-semibold ${done ? "text-slate-400 line-through dark:text-muted" : ""}">${esc(it.title)} <span class="font-mono text-[10.5px] font-normal text-slate-400 dark:text-muted">${esc(it.course)}</span></span><span class="block text-xs text-slate-500 dark:text-muted">${esc(it.detail)}</span></span>
        <span class="shrink-0 font-mono text-[11px] text-slate-400 dark:text-muted">${done ? "DONE" : `${it.minutes} MIN`}</span>
        <span class="sr-only">${done ? "done" : current ? "next up" : ""}</span>
      </li>`;
  }).join("")}</ol>`;
}

// ---- Getting started: what a new user should do first, ticked off from their own data ----
const START_KEY = "getting-started-hidden";
function gettingStartedHtml() {
  const g = TD.start;
  if (!g) return "";
  let hidden = false;
  try { hidden = localStorage.getItem(START_KEY) === "1"; } catch {}
  const steps = [
    { done: g.notes > 0, title: "Bring in your notes", text: g.notes ? `${plural(g.notes, "note")} ${state.source === "samples" ? "(samples, so you can try everything)" : ""} are ready. Add your own by connecting Granola or dropping PDFs and photos into Library.` : "Connect Granola or drop PDFs and photos into Library.", go: "library/notes", label: "Open Library" },
    { done: g.asked, title: "Ask your notes a question", text: "Answers come only from your notes, with every source footnoted.", go: "learn/ask", label: "Ask" },
    { done: g.made > 0, title: "Make practice from a lecture", text: "Pick a lecture and StudyDeck writes quiz questions, flashcards or problems, each checked against the note.", go: "practice/quiz", label: "Make questions" },
    { done: g.exam, title: "Add your next exam", text: "Give its date and which lectures it covers; Today then plans your study around it.", go: "practice/tests", label: "Add an exam" },
  ];
  const done = steps.filter((x) => x.done).length;
  if (hidden || done === steps.length) return "";
  return `<section class="sd-card reveal p-5" data-getting-started aria-label="Getting started">
      <div class="flex items-start justify-between gap-3">
        <div><div class="sd-kicker">Getting started · ${done} of ${steps.length} done</div><h2 class="mt-1 text-lg font-bold">Four steps to your first study session</h2></div>
        <button data-start-hide class="sd-btn-ghost !min-h-9 shrink-0 text-xs">Hide</button>
      </div>
      <div class="mt-3 h-1 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10"><span class="block h-full rounded-full bg-gradient-to-r from-brand-500 to-cyan" style="width:${Math.round((100 * done) / steps.length)}%"></span></div>
      <ol class="mt-2">${steps.map((x, i) => `<li class="sd-row !items-start">
        <span class="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full ${x.done ? "bg-emerald-500 text-white dark:bg-ok dark:text-ink-950" : "ring-[1.6px] ring-slate-300 font-mono text-[11px] text-slate-500 dark:ring-white/20 dark:text-muted"}">${x.done ? icon("check", "h-3.5 w-3.5") : i + 1}</span>
        <span class="min-w-0 flex-1"><span class="block font-semibold ${x.done ? "text-slate-400 line-through dark:text-muted" : ""}">${x.title}</span><span class="block text-sm text-slate-500 dark:text-muted">${esc(x.text)}</span></span>
        ${x.done ? `<span class="sd-badge sd-badge-ok shrink-0">Done</span>` : `<a href="#/${x.go}" class="sd-btn shrink-0 !min-h-9 text-xs">${x.label}</a>`}
      </li>`).join("")}</ol>
    </section>`;
}

const longDate = () => {
  const d = new Date();
  return `${d.toLocaleDateString("en-GB", { weekday: "long" })}, ${d.getDate()} ${d.toLocaleDateString("en-GB", { month: "long" })}`;
};

export function renderToday() {
  const p = TD.plan;
  const head = `<div class="fade-in"><div class="sd-kicker">${longDate()}</div><h1 class="mt-1 text-3xl font-extrabold tracking-tight">Today</h1>`;
  if (!p) { $("studyBody").innerHTML = `${head}<div class="py-20 text-center text-slate-400"><span class="dots"><span></span><span></span><span></span></span></div></div>`; return; }
  if (TD.summary) return renderSummary();
  const run = TD.run;
  const items = run ? run.steps : p.items;
  const doneCount = run ? run.done.length : 0;
  const cram = p.cram;
  const cramNew = TD.today?.cram?.newPerDay;
  const next = p.plans[0];
  const lede = [next ? `${next.exam.name} (${next.exam.course}) ${next.daysLeft === 0 ? "is today" : next.daysLeft === 1 ? "is tomorrow" : `in ${next.daysLeft} days`}` : "", items.length ? `today's plan takes about ${p.totalMinutes} minutes` : ""].filter(Boolean).join(". ");
  const current = items.length ? items[run ? Math.min(run.idx, items.length - 1) : 0] : null;
  const mins = [20, 30, 45, 60, 90].map((m) => `<button data-today-min="${m}" class="min-h-9 rounded-lg px-2.5 font-mono text-[11px] ${TD.minutes === m ? "bg-brand-600 text-white" : "text-slate-500 ring-1 ring-slate-200 hover:text-slate-800 dark:text-muted dark:ring-white/10 dark:hover:text-slate-200"}" aria-pressed="${TD.minutes === m}">${m} MIN</button>`).join("");
  const m = TD.mistakes;
  const due = m ? (m.dueQuestions || 0) + (m.dueProblems || 0) : 0;
  $("studyBody").innerHTML = `${head}
    ${lede ? `<p class="mt-1 max-w-[64ch] text-slate-600 dark:text-slate-300">${esc(lede.charAt(0).toUpperCase() + lede.slice(1))}.</p>` : ""}
    <div class="mt-7 grid gap-9 lg:grid-cols-[1.6fr_1fr]">
      <div class="min-w-0 space-y-7">
        ${gettingStartedHtml()}
        ${cram ? `<div class="reveal rounded-2xl bg-gradient-to-br from-rose-500 to-orange-500 p-4 text-white shadow-card" role="status"><div class="text-sm font-bold">Cram mode: ${esc(cram.name)} (${esc(cram.course)}) ${cram.daysLeft === 0 ? "is today" : cram.daysLeft === 1 ? "is tomorrow" : `is in ${cram.daysLeft} days`}</div>
          <div class="mt-1 text-xs opacity-90">Today's plan leads with that exam's weakest topics, keeps card rounds short${cramNew ? `, allows up to ${cramNew} new ${esc(cram.course)} cards` : ""}, and skips anything that spends Claude usage on making new material. A mock exam in the professor's format is under Practice tests.</div></div>` : ""}
        ${current ? `<div class="sd-hero reveal">
          <span class="sd-badge">${run ? `STEP ${Math.min(run.idx + 1, items.length)} OF ${items.length}` : "UP NEXT"} · ${current.minutes} MIN</span>
          <h2 class="mt-2 text-[22px] font-bold tracking-tight">${esc(current.title)}</h2>
          <p class="mt-1 text-slate-600 dark:text-slate-300">${esc(current.detail)}</p>
          <div class="mt-5 flex flex-wrap gap-2.5">${run
            ? `<button data-today-resume class="sd-btn">${icon("redo")} Continue: step ${Math.min(run.idx + 1, items.length)}</button><button data-today-stop class="sd-btn-ghost">Start over</button>`
            : `<button data-today-start class="sd-btn">Start</button>`}</div>
        </div>` : ""}
        <section class="reveal">
          <div class="flex flex-wrap items-end justify-between gap-3">
            <div><h2 class="text-lg font-bold">Today's plan</h2><p class="sd-kicker mt-0.5">${run ? `${doneCount} of ${plural(items.length, "step")} done` : `${p.totalMinutes} of your ${p.budget} minutes · every class · soonest exam first`}</p></div>
            ${run ? "" : `<div class="flex flex-wrap gap-1.5" role="group" aria-label="How much time do you have">${mins}</div>`}
          </div>
          <div class="mt-3">${items.length ? stepsHtml(items, run) : `<p class="py-4 text-sm text-slate-500 dark:text-muted">${TD.start && TD.start.made === 0 ? "Nothing to study yet. Make questions, flashcards or problems from a lecture and they'll appear here, planned around your exams." : "Nothing due right now. Come back tomorrow, or practise anything under Practice."}</p>`}</div>
          ${!run && p.optional?.length ? `<div class="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 dark:bg-amber-500/10 dark:text-amber-100">${p.optional.map((o, i) => `<div class="flex flex-wrap items-center gap-2"><span class="min-w-0 flex-1">${esc(o.title)} (${esc(o.course)}): ${esc(o.detail)}</span><button data-today-optional="${i}" class="min-h-10 rounded-lg bg-amber-200/70 px-3 font-bold text-amber-950 hover:bg-amber-200 dark:bg-amber-400/20 dark:text-amber-100">Make it</button></div>`).join("")}</div>` : ""}
        </section>
      </div>
      <aside class="reveal min-w-0">
        <svg width="0" height="0" class="absolute" aria-hidden="true"><defs><linearGradient id="sdRing"><stop stop-color="#8b5cf6"/><stop offset="1" stop-color="#22d3ee"/></linearGradient></defs></svg>
        <div class="sd-kicker">Exam readiness</div>
        ${p.plans.length ? `<div class="divide-y divide-slate-200/70 dark:divide-white/10">${p.plans.slice(0, 4).map(examCardHtml).join("")}</div>` : `<p class="py-3 text-sm text-slate-500 dark:text-muted">No exams on your list. Add one under Practice tests and today's plan will aim at it.</p>`}
        <div data-weakest class="mt-7">
          <div class="sd-kicker">Weakest topics</div>
          ${(TD.weak || []).length ? TD.weak.map((w) => `<div class="flex items-center gap-3 py-2 text-sm"><span class="shrink-0 text-amber-700 dark:text-warn">${icon("warn", "h-4 w-4")}</span><span class="min-w-0 flex-1"><span class="block truncate font-medium">${esc(w.section)}</span><span class="block truncate font-mono text-[10.5px] text-slate-400 dark:text-muted">${esc(w.course)} · ${esc(w.title)}</span></span><span class="h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10"><span class="block h-full rounded-full bg-gradient-to-r from-rose-400 to-amber-400" style="width:${Math.round((w.mastery.score || 0) * 100)}%"></span></span></div>`).join("")
            : `<p class="py-2 text-sm text-slate-500 dark:text-muted">Nothing weak yet: as you practise, the app spots the topics you miss most.</p>`}
        </div>
        <div class="sd-kicker mt-7">Mistakes due</div>
        <div class="flex items-center gap-3 py-3 text-sm">${due
          ? `<span class="font-semibold">${plural(due, "mistake")} to review</span><button data-mistakes="any" class="sd-btn-ghost ml-auto !min-h-9 text-xs">Review</button>`
          : `<span class="text-slate-500 dark:text-muted">None due today</span>`}</div>
        ${state.streak ? `<div class="sd-kicker mt-4 flex items-center gap-2">${icon("trend")} STREAK ${state.streak} ${state.streak === 1 ? "DAY" : "DAYS"}</div>` : ""}
      </aside>
    </div>
  </div>`;
}

// ---------- running the plan ----------

function renderBar() {
  const bar = $("todayBar");
  if (!bar) return;
  const run = TD.run;
  if (!run || S.sub === "today" || run.idx >= run.steps.length) { bar.innerHTML = ""; bar.classList.add("hidden"); return; }
  const step = run.steps[run.idx];
  const last = run.idx === run.steps.length - 1;
  bar.classList.remove("hidden");
  bar.innerHTML = `<div class="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-3 px-4 py-2 md:px-8" role="region" aria-label="Today's plan">
      <div class="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-ink-700"><div class="h-full rounded-full bg-brand-500 transition-all" style="width:${Math.round((100 * run.done.length) / run.steps.length)}%"></div></div>
      <div class="min-w-0 flex-1 text-xs"><span class="font-extrabold text-brand-600 dark:text-brand-300">Today · step ${run.idx + 1} of ${run.steps.length}</span> <span class="font-semibold text-slate-600 dark:text-slate-300">${esc(step.title)}</span></div>
      <button data-today-next class="min-h-10 rounded-xl bg-brand-600 px-4 text-xs font-extrabold text-white hover:bg-brand-700">${last ? "Finish for today" : "Done, next step →"}</button>
      <button data-today-pause class="min-h-10 rounded-xl px-3 text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-ink-700">Pause</button>
    </div>`;
}

async function startRun() {
  const p = TD.plan;
  if (!p || !p.items.length) return;
  TD.run = {
    date: todayKey(), steps: p.items, idx: 0, done: [], startedAt: Date.now(),
    before: Object.fromEntries(p.plans.map((x) => [x.exam.id, x.readiness.score])),
  };
  saveRun();
  return goStep();
}

async function goStep() {
  const run = TD.run;
  if (!run) return;
  if (run.idx >= run.steps.length) return finishRun();
  renderBar();
  const step = run.steps[run.idx];
  await startPlanStep(step, () => TD.run === run && run.steps[run.idx] === step);
  renderBar();
}

async function nextStep() {
  const run = TD.run;
  if (!run) return;
  if (!run.done.includes(run.idx)) run.done.push(run.idx);
  run.idx++;
  saveRun();
  if (run.idx >= run.steps.length) return finishRun();
  return goStep();
}

async function finishRun() {
  const run = TD.run;
  S.sub = "today";
  renderBar();
  await loadToday();
  const p = TD.plan;
  TD.summary = {
    steps: run.done.length,
    minutes: Math.max(1, Math.round((Date.now() - run.startedAt) / 60000)),
    exams: (p?.plans ?? []).slice(0, 3).map((x) => ({ name: x.exam.name, course: x.exam.course, before: run.before[x.exam.id], after: x.readiness.score, next: x.next, daysLeft: x.daysLeft })),
    tomorrow: TD.today?.forecast?.[1] ?? 0,
  };
  TD.run = null;
  saveRun();
  renderToday();
}

function renderSummary() {
  const s = TD.summary;
  $("studyBody").innerHTML = `<div class="space-y-5 fade-in">${subSwitch()}
    <div class="${panelCls} space-y-4 text-center !p-8">
      <div class="grid place-items-center text-brand-400" aria-hidden="true">${icon("trophy", "h-12 w-12")}</div>
      <h2 class="text-2xl font-extrabold">Done for today</h2>
      <p class="text-sm font-semibold text-slate-500 dark:text-slate-400">${plural(s.steps, "step")} in about ${plural(s.minutes, "minute")}.</p>
      <div class="mx-auto max-w-md space-y-3 text-left">${s.exams.map((e) => {
        const b = e.before === undefined ? null : Math.round(e.before * 100);
        const a = Math.round(e.after * 100);
        return `<div class="rounded-2xl bg-slate-50 p-3 dark:bg-ink-700/50"><div class="text-sm font-extrabold">${esc(e.name)} <span class="text-[10px] text-slate-400">${esc(e.course)}</span></div>
          <div class="text-sm">Readiness ${b === null ? "" : `${b}% → `}<b class="${toneOf(a)}">${a}%</b>${b !== null && a !== b ? ` (${a > b ? "+" : ""}${a - b})` : ""}</div>
          <div class="text-xs text-slate-500 dark:text-slate-400">Next: ${esc(e.next)}</div></div>`;
      }).join("")}</div>
      <p class="text-xs font-semibold text-slate-500 dark:text-slate-400">Tomorrow: ${s.tomorrow ? `${plural(s.tomorrow, "card")} come due.` : "no cards are due yet."}</p>
      <button data-today-again class="${btnGhost}">Back to today's plan</button>
    </div></div>`;
}

export function init() {
  document.addEventListener("click", async (e) => {
    if (e.target.closest("[data-start-hide]")) { try { localStorage.setItem(START_KEY, "1"); } catch {} return renderToday(); }
    const t = e.target.closest("[data-today-start],[data-today-resume],[data-today-stop],[data-today-next],[data-today-pause],[data-today-min],[data-today-again],[data-today-optional]");
    if (!t) return;
    if (t.hasAttribute("data-today-start")) return startRun();
    if (t.dataset.todayOptional) return startPlanStep(TD.plan.optional[Number(t.dataset.todayOptional)]);
    if (t.hasAttribute("data-today-resume")) return goStep();
    if (t.hasAttribute("data-today-next")) return nextStep();
    if (t.hasAttribute("data-today-pause")) { S.sub = "today"; renderBar(); return loadToday(); }
    if (t.hasAttribute("data-today-stop")) { if (!confirm("Start today's plan over?")) return; TD.run = null; saveRun(); return loadToday(); }
    if (t.hasAttribute("data-today-again")) { TD.summary = null; return loadToday(); }
    if (t.dataset.todayMin) {
      TD.minutes = Number(t.dataset.todayMin);
      try { localStorage.setItem(MIN_KEY, String(TD.minutes)); } catch {}
      return loadToday();
    }
  });
}

export { renderBar as renderTodayBar, fmtNum as _fmtNum };
