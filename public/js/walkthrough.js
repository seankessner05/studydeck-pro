// ---- "Walk me through it on the graph": a step-by-step lesson on a question's own graph ----
// The server sends every step already drawn (and the in-between pictures when a curve slides into place); this only
// plays them. Claude chose what each step shows and says, and every step carries a quote from your notes.
import { Q, api, esc } from "./core.js";
import { closeDialog, dialogOf, openDialog } from "./dialog.js";
import { figureSvg } from "./graph.js";

const WT = { steps: [], i: 0, noteId: null, anim: null };
const calm = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function draw(figure) {
  const box = document.querySelector("[data-wt-figure]");
  if (box) box.innerHTML = figureSvg(figure);
}

/** The open walkthrough dialog's note line and body, or null when it was closed. */
function parts() {
  const panel = dialogOf("walkthrough");
  return panel ? { note: panel.querySelector("[data-dialog-note]"), body: panel.querySelector("[data-dialog-body]") } : null;
}

function render() {
  const d = parts();
  if (!d) return;
  const s = WT.steps[WT.i];
  const last = WT.i === WT.steps.length - 1;
  d.note.textContent = `Step ${WT.i + 1} of ${WT.steps.length} · drawn by the app from the graph's equations`;
  d.body.innerHTML = `<div class="space-y-3 p-4">
      <div data-wt-figure></div>
      <p class="text-base font-semibold leading-relaxed" aria-live="polite">${esc(s.say)}</p>
      <div class="rounded-2xl bg-sun/20 px-4 py-2.5 text-xs leading-relaxed text-amber-900 dark:text-sun"><span class="mr-1 text-[10px] font-extrabold uppercase tracking-wider opacity-70">From your notes</span>“${esc(s.quote)}”</div>
      <div class="flex items-center gap-2">
        <button type="button" data-wt-prev class="min-h-11 rounded-xl border border-slate-200 px-4 text-sm font-bold disabled:opacity-40 dark:border-ink-600" ${WT.i ? "" : "disabled"}>← Back</button>
        <div class="flex flex-1 justify-center gap-1.5" aria-hidden="true">${WT.steps.map((_, k) => `<span class="h-2 w-2 rounded-full ${k === WT.i ? "bg-brand-500" : "bg-slate-300 dark:bg-ink-600"}"></span>`).join("")}</div>
        <button type="button" data-wt-next class="min-h-11 rounded-xl bg-brand-600 px-5 text-sm font-extrabold text-white hover:bg-brand-700">${last ? "Done" : "Next →"}</button>
      </div></div>`;
  clearTimeout(WT.anim);
  // A curve that arrives in this step slides there from where it was; with reduced motion it just appears.
  const frames = calm() ? [] : s.frames || [];
  let k = 0;
  const play = () => {
    if (!dialogOf("walkthrough") || WT.steps[WT.i] !== s) return;
    if (k < frames.length) { draw(frames[k++]); WT.anim = setTimeout(play, 140); }
    else draw(s.figure);
  };
  play();
  d.body.querySelector("[data-wt-next]")?.focus();
}

async function open(opener) {
  const q = Q.queue[Q.idx];
  if (!q) return;
  const d = openDialog("walkthrough", "On the graph, step by step", opener, () => clearTimeout(WT.anim));
  d.note.textContent = "Claude is planning the steps; the app draws them…";
  d.body.innerHTML = `<div class="flex items-center gap-2 p-6 text-sm font-semibold text-slate-500"><span class="dots"><span></span><span></span><span></span></span>Making a walkthrough (one Claude call, then it's saved)</div>`;
  const r = await api("/api/study/quiz/walkthrough", "POST", { questionId: q.id });
  if (!dialogOf("walkthrough")) return;
  if (!r.ok) {
    d.note.textContent = "";
    d.body.innerHTML = `<p class="p-6 text-sm font-semibold text-red-600 dark:text-red-400" role="alert">${esc(r.data.error || "The walkthrough couldn't be made.")}</p>`;
    return;
  }
  Object.assign(WT, { steps: r.data.steps, i: 0, noteId: r.data.noteId });
  render();
}

/** The button under an answered question that has a graph. */
export const walkButtonHtml = (q) => (q?.figure ? `<button id="walkBtn" data-walk class="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold hover:bg-slate-50 dark:border-ink-600 dark:hover:bg-ink-700">▶ Walk me through it on the graph</button>` : "");

export function init() {
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-walk],[data-wt-prev],[data-wt-next]");
    if (!t) return;
    if (t.hasAttribute("data-walk")) return open(t);
    if (t.hasAttribute("data-wt-prev") && WT.i > 0) { WT.i--; return render(); }
    if (t.hasAttribute("data-wt-next")) {
      if (WT.i < WT.steps.length - 1) { WT.i++; return render(); }
      return closeDialog();
    }
  });
}
