// ---- The mistake review deck: misses come back (1, 3 and 7 days later), problems with new numbers ----
import { $, Q, S, api, esc, plural, state } from "./core.js";
import { setView } from "./shell.js";
import { icon } from "./icons.js";
import { renderStudy } from "./cards.js";
import { renderQuizPlay } from "./quiz.js";
import { PRB, renderProblemPlay } from "./problems.js";
import { showToast } from "./trash.js";

/** The banner on the Quiz and Problems home screens when mistakes are due. */
export function mistakesBannerHtml(m, kind) {
  const n = kind === "quiz" ? m?.dueQuestions : m?.dueProblems;
  if (!n) return "";
  const what = kind === "quiz" ? `${n} ${n === 1 ? "question" : "questions"} you missed` : `${n} ${n === 1 ? "problem" : "problems"} you missed, with new numbers`;
  return `<div class="flex flex-wrap items-center gap-3 rounded-2xl bg-rose-50 p-4 ring-1 ring-rose-200 dark:bg-rose-500/10 dark:ring-rose-500/30">
      <span class="min-w-0 flex-1 text-sm font-semibold text-rose-900 dark:text-rose-200"><b>Mistake review:</b> ${what} ${n === 1 ? "is" : "are"} due. Three right in a row and ${n === 1 ? "it leaves" : "they leave"} the deck.</span>
      <button data-mistakes="${kind}" class="min-h-10 rounded-xl bg-rose-600 px-4 text-sm font-extrabold text-white hover:bg-rose-700">Review ${n}</button></div>`;
}

/** Start reviewing: "quiz" for questions, "problems" for problems; "any" picks questions first. */
export async function startMistakes(kind = "any") {
  let which = kind;
  if (kind === "any") {
    const c = await api(`/api/study/mistakes?course=${encodeURIComponent(state.course)}`);
    which = c.ok && c.data.dueQuestions ? "quiz" : "problems";
  }
  const r = await api("/api/study/mistakes/start", "POST", { course: state.course, kind: which });
  if (!r.ok) return showToast(r.data.error || "Nothing to review right now.");
  if (r.data.kind === "quiz") {
    Object.assign(Q, { mode: "play", runId: r.data.runId, queue: r.data.questions, idx: 0, picked: [], dot: null, result: null, explain: null, asked: 0, correct: 0, t0: Date.now(), qT0: Date.now(), busy: false, summary: null });
    S.sub = "quiz";
    setView("study");
    return renderQuizPlay();
  }
  Object.assign(PRB, { mode: "play", runId: r.data.runId, queue: r.data.problems, idx: 0, input: "", hintShown: false, hinted: false, result: null, busy: false, qT0: Date.now(), summary: null, steps: null });
  S.sub = "problems";
  setView("study");
  return renderProblemPlay();
}

// ---- the Mistakes screen (Practice › Mistakes) ----
export const MH = { data: null };

export async function loadMistakesHome() {
  const r = await api(`/api/study/mistakes?course=${encodeURIComponent(state.course)}`);
  MH.data = r.ok ? r.data : { dueQuestions: 0, dueProblems: 0, open: 0, cleared: 0 };
  if (S.sub === "mistakes") renderMistakesHome();
}

export function renderMistakesHome() {
  const m = MH.data;
  const head = `<div class="sd-kicker">${esc(state.course === "all" ? "All classes" : state.course)} · Mistakes</div>
    <h1 class="mt-1 text-3xl font-extrabold tracking-tight">Mistakes</h1>
    <p class="mt-1 max-w-[62ch] text-slate-600 dark:text-slate-300">Questions and problems you missed on the first try come back after 1, 3 and 7 days. Three right in a row and they leave the deck.</p>`;
  if (!m) { $("studyBody").innerHTML = `<div class="space-y-5">${head}<div class="py-16 text-center text-slate-400"><span class="dots"><span></span><span></span><span></span></span></div></div>`; return; }
  const due = (m.dueQuestions || 0) + (m.dueProblems || 0);
  const body = due
    ? `${mistakesBannerHtml(m, "quiz")}${mistakesBannerHtml(m, "problems")}`
    : `<div class="sd-card flex items-center gap-4 p-5"><span class="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-ok">${icon("check", "h-5 w-5")}</span>
        <div><div class="font-semibold">No mistakes due</div><div class="text-sm text-slate-500 dark:text-muted">${m.open ? `${plural(m.open, "mistake")} waiting for a later day` : "Nothing waiting"}${m.cleared ? ` · ${plural(m.cleared, "mistake")} cleared` : ""}</div></div></div>`;
  $("studyBody").innerHTML = `<div class="space-y-5 fade-in">${head}${body}</div>`;
}

export function init() {
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-mistakes]");
    if (b) startMistakes(b.dataset.mistakes);
  });
}
