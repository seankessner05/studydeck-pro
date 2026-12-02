// ---- The mistake review deck: misses come back (1, 3 and 7 days later), problems with new numbers ----
import { Q, S, api, state } from "./core.js";
import { setView } from "./shell.js";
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
  setView("study");
  if (r.data.kind === "quiz") {
    Object.assign(Q, { mode: "play", runId: r.data.runId, queue: r.data.questions, idx: 0, picked: [], dot: null, result: null, explain: null, asked: 0, correct: 0, t0: Date.now(), qT0: Date.now(), busy: false, summary: null });
    S.sub = "quiz";
    renderStudy();
    return renderQuizPlay();
  }
  Object.assign(PRB, { mode: "play", runId: r.data.runId, queue: r.data.problems, idx: 0, input: "", hintShown: false, hinted: false, result: null, busy: false, qT0: Date.now(), summary: null, steps: null });
  S.sub = "problems";
  renderStudy();
  return renderProblemPlay();
}

export function init() {
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-mistakes]");
    if (b) startMistakes(b.dataset.mistakes);
  });
}
