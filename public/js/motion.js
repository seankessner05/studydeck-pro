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

function scan(io) {
  numberFigures();
  document.querySelectorAll(".reveal:not(.in)").forEach((el) => (io ? io.observe(el) : el.classList.add("in")));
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
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; scan(io); updateBar(); });
  }).observe(document.body, { childList: true, subtree: true });
  scan(io);
  if (!calm()) {
    import("/vendor/auto-animate/index.mjs").then((m) => { autoAnimate = m.default ?? m.autoAnimate; scan(io); }).catch(() => {});
  }
}
