// ---- Adding PDFs: a button and drag-and-drop on the Notes screen, plus the watched folder ----
// A PDF becomes an Inbox note (split by page) on the server; filing it to a class works like any other Inbox note.
import { $, api, esc } from "./core.js";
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

const openInbox = { label: "Open Inbox", run: () => selectCourse("unsorted") };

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
      const r = await api("/api/sources/pdf", "POST", { name: f.name, data: toBase64(await f.arrayBuffer()) });
      if (!r.ok) { showToast(`${f.name}: ${r.data.error || "couldn't be added."}`); continue; }
      if (r.data.status === "duplicate") { showToast(`${f.name} was already added, as “${r.data.title}”.`, openInbox); continue; }
      added++;
      const scans = r.data.scannedPages.length ? ` ${r.data.scannedPages.length} page${r.data.scannedPages.length === 1 ? " had" : "s had"} nothing readable (handwriting usually isn't).` : "";
      const read = r.data.ocrPages?.length ? ` ${r.data.ocrPages.length} read from a scan.` : "";
      showToast(`Added “${r.data.title}” (${r.data.pages} page${r.data.pages === 1 ? "" : "s"}) to your Inbox.${read}${scans}`, openInbox);
    }
  } finally {
    SRC.busy = false;
    if (status) status.textContent = "";
    if (added) await Promise.all([loadNotes(), refreshState()]);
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
