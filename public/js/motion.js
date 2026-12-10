// ---- Scrolling and motion ----
// The reading bar under the header follows whichever screen is scrolling; sections marked .reveal fade in the first
// time they come into view; graphs are numbered as figures; lists marked data-animate slide their rows when items come and go (AutoAnimate).
// With "reduce motion" on, everything simply shows: no fades, no sliding.
import { $ } from "./core.js";

const calm = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const SCROLLERS = ["messages", "notesGrid", "studyView"];

function updateBar() {
  const el = SCROLLERS.map((id) => $(id)).find((x) => x && x.offsetParent !== null && x.scrollHeight > x.clientHeight + 4);
  const pct = el ? (100 * el.scrollTop) / Math.max(1, el.scrollHeight - el.clientHeight) : 0;
  $("readbar").style.width = `${Math.min(100, Math.max(0, pct))}%`;
}

let autoAnimate = null;
const animated = new WeakSet();

/** Number the figures on each screen 1, 2, 3… in the order they appear. */
function numberFigures() {
  for (const id of ["studyBody", "messages", "sourceBody"]) {
    $(id)?.querySelectorAll("[data-fig-n]").forEach((el, i) => { if (el.textContent !== String(i + 1)) el.textContent = String(i + 1); });
  }
}

// Screens whose sections have already faded in once: when such a screen redraws (a minute chip, coming back to it, the
// window regaining focus) its sections simply appear, rather than blanking and fading in again.
const revealed = new Set();

function scan(io) {
  numberFigures();
  const fresh = document.querySelectorAll(".reveal:not(.in)");
  const screen = location.hash || "#";
  const again = revealed.has(screen);
  fresh.forEach((el) => {
    if (!io || again) el.classList.add("no-anim", "in");
    else io.observe(el);
  });
  if (fresh.length) revealed.add(screen);
  if (autoAnimate) {
    document.querySelectorAll("[data-animate]").forEach((el) => {
      if (animated.has(el)) return;
      animated.add(el);
      autoAnimate(el, { duration: 200 });
    });
  }
}

export function init() {
  for (const id of SCROLLERS) $(id)?.addEventListener("scroll", updateBar, { passive: true });
  addEventListener("resize", updateBar);
  const io = calm() || !("IntersectionObserver" in window)
    ? null
    : new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.08 });
  let queued = false;
  const mo = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; scan(io); updateBar(); });
  });
  // only the screens and the source panel change in ways that need this (not dialogs or the header)
  for (const id of ["mainCol", "source"]) if ($(id)) mo.observe($(id), { childList: true, subtree: true });
  scan(io);
  if (!calm()) {
    import("/vendor/auto-animate/index.mjs").then((m) => { autoAnimate = m.default ?? m.autoAnimate; scan(io); }).catch(() => {});
  }
}
