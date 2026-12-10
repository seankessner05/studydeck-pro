// ---- Adding PDFs: a button and drag-and-drop on the Notes screen, plus the watched folder ----
// A PDF becomes an Inbox note (split by page) on the server; filing it to a class works like any other Inbox note.
import { $, api, esc, hooks, state, KIND_LABEL, REFERENCE_KINDS } from "./core.js";
import { loadNotes, refreshState, selectCourse } from "./shell.js";
import { showToast } from "./trash.js";

const SRC = { folder: null, lastEvent: 0, busy: false };
const MAX_MB = 30;

/** ArrayBuffer → base64, in chunks so a large file doesn't overflow the call stack. */
function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Where the source goes: the class picked in the Library (or the Inbox), and what kind it is. Both optional. */
const FORM = { courseTouched: false };
const chosen = () => ({ kind: $("srcKind")?.value || undefined, course: $("srcCourse")?.value || undefined });
const where = (course) => ({ label: course ? `Open ${course}` : "Open Inbox", run: () => selectCourse(course || "unsorted") });
const courseOfNote = (noteId) => (noteId.split("/")[0] === "unsorted" ? "" : noteId.split("/")[0]);

/** The "file under" list: Inbox plus the classes. Follows the class you're looking at until you pick one yourself. */
function fillTargets() {
  const sel = $("srcCourse");
  if (!sel) return;
  const keep = sel.value;
  const classes = state.courses.filter((c) => !c.archived && c.id !== "unsorted");
  sel.innerHTML = `<option value="">Inbox: I'll decide later</option>${classes.map((c) => `<option value="${esc(c.id)}">${esc(c.id)} · ${esc(c.name)}</option>`).join("")}`;
  const want = FORM.courseTouched ? keep : classes.some((c) => c.id === state.course) ? state.course : "";
  sel.value = classes.some((c) => c.id === want) ? want : "";
}

function showKindHint() {
  const hint = $("srcKindHint"), k = $("srcKind")?.value;
  if (!hint) return;
  hint.classList.toggle("hidden", !REFERENCE_KINDS.includes(k));
  hint.textContent = REFERENCE_KINDS.includes(k) ? `${KIND_LABEL[k]}: chat can search it and cite it, but it is never turned into cards, quizzes or problems, and it doesn't count as a lecture.` : "";
}

/** "a textbook note", "3 past exam notes" (a long source is split into several). */
const filedAs = (r, kind) => {
  const k = kind ? `${KIND_LABEL[kind].toLowerCase()} ` : "";
  return r.noteIds?.length > 1 ? `${r.noteIds.length} ${k}notes` : `a ${k}note`;
};
/** " as a textbook note to ECON301": says what it became only when that isn't the plain case (one note, no kind). */
const landed = (r, kind, course) => `${kind || r.noteIds?.length > 1 ? ` as ${filedAs(r, kind)}` : ""} to ${course || "your Inbox"}`;

async function addFiles(files) {
  const pdfs = [...files].filter((f) => /\.(pdf|png|jpe?g)$/i.test(f.name) || ["application/pdf", "image/png", "image/jpeg"].includes(f.type));
  if (!pdfs.length) return showToast("Only PDFs and photos (PNG or JPEG) can be added.");
  if (SRC.busy) return;
  SRC.busy = true;
  const status = $("pdfStatus");
  let added = 0;
  try {
    for (const f of pdfs) {
      if (f.size > MAX_MB * 1024 * 1024) { showToast(`${f.name} is over ${MAX_MB} MB.`); continue; }
      if (status) status.textContent = `Reading ${f.name}… (a scan takes a few seconds a page)`;
      const { kind, course } = chosen();
      const r = await api("/api/sources/pdf", "POST", { name: f.name, data: toBase64(await f.arrayBuffer()), kind, course });
      if (!r.ok) { showToast(`${f.name}: ${r.data.error || "couldn't be added."}`); continue; }
      if (r.data.status === "duplicate") { showToast(`${f.name} was already added, as “${r.data.title}”.`, where(courseOfNote(r.data.noteId))); continue; }
      added++;
      const scans = r.data.scannedPages.length ? ` ${r.data.scannedPages.length} page${r.data.scannedPages.length === 1 ? " had" : "s had"} nothing readable (handwriting usually isn't).` : "";
      const read = r.data.ocrPages?.length ? ` ${r.data.ocrPages.length} read from a scan.` : "";
      showToast(`Added “${r.data.title}” (${r.data.pages} page${r.data.pages === 1 ? "" : "s"})${landed(r.data, kind, course)}.${read}${scans}`, where(course));
    }
  } finally {
    SRC.busy = false;
    if (status) status.textContent = "";
    if (added) await Promise.all([loadNotes(), refreshState()]);
  }
}

async function addPastedText() {
  const status = $("pasteStatus"), text = $("pasteText").value;
  if (SRC.busy) return;
  SRC.busy = true;
  $("pasteAdd").disabled = true;
  try {
    const { kind, course } = chosen();
    const r = await api("/api/sources/text", "POST", { title: $("pasteTitle").value, text, kind, course });
    if (!r.ok) { if (status) status.textContent = r.data.error || "That text couldn't be added."; return; }
    if (r.data.status === "duplicate") { if (status) status.textContent = ""; showToast(`That text was already added, as “${r.data.title}”.`, where(courseOfNote(r.data.noteId))); return; }
    $("pasteText").value = "";
    $("pasteTitle").value = "";
    if (status) status.textContent = "";
    showToast(`Added “${r.data.title}” (${r.data.pages} part${r.data.pages === 1 ? "" : "s"})${landed(r.data, kind, course)}.`, where(course));
    await Promise.all([loadNotes(), refreshState()]);
  } finally {
    SRC.busy = false;
    $("pasteAdd").disabled = false;
  }
}

/** New PDFs picked up from the watched folder while the app is open: say so and refresh the notes. */
async function checkFolder() {
  const r = await api("/api/sources");
  if (!r.ok) return;
  SRC.folder = r.data.folder;
  const hint = $("pdfFolderHint");
  // the folder's name, with its full path on hover
  if (hint) hint.innerHTML = SRC.folder ? `or save them in the <span class="font-semibold text-slate-700 dark:text-slate-200" title="${esc(SRC.folder.replace(/^\/Users\/[^/]+/, "~"))}">${esc(SRC.folder.split("/").filter(Boolean).pop())}</span> folder` : "";
  const fresh = r.data.events.filter((e) => e.at > SRC.lastEvent);
  if (SRC.lastEvent && fresh.length) {
    const ok = fresh.filter((e) => e.result);
    if (ok.length) {
      showToast(ok.length === 1 ? `Added “${ok[0].result.title}” from your PDF folder to the Inbox.` : `Added ${ok.length} PDFs from your folder to the Inbox.`, openInbox);
      await Promise.all([loadNotes(), refreshState()]);
    }
    for (const e of fresh.filter((x) => x.error)) showToast(`${e.file}: ${e.error}`);
  }
  SRC.lastEvent = Math.max(SRC.lastEvent || 1, ...r.data.events.map((e) => e.at));
}

export function init() {
  hooks.sourceTargets = fillTargets;
  fillTargets();
  $("srcCourse")?.addEventListener("change", () => { FORM.courseTouched = true; });
  $("srcKind")?.addEventListener("change", showKindHint);
  $("pasteToggle")?.addEventListener("click", () => {
    const form = $("pasteForm"), open = form.classList.toggle("hidden") === false;
    $("pasteToggle").setAttribute("aria-expanded", String(open));
    if (open) $("pasteText").focus();
  });
  $("pasteForm")?.addEventListener("submit", (e) => { e.preventDefault(); addPastedText(); });
  const input = $("pdfInput");
  if (input) input.addEventListener("change", () => { addFiles(input.files); input.value = ""; });
  const view = $("notesView");
  if (view) {
    view.addEventListener("dragover", (e) => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); view.classList.add("ring-4", "ring-brand-300"); } });
    view.addEventListener("dragleave", (e) => { if (e.target === view) view.classList.remove("ring-4", "ring-brand-300"); });
    view.addEventListener("drop", (e) => { e.preventDefault(); view.classList.remove("ring-4", "ring-brand-300"); if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files); });
  }
  checkFolder();
  setInterval(checkFolder, 30_000);
}
