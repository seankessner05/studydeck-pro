// ---- Obsidian: recorded class notes copied into your vault ----
// The server copies each recorded lecture once into the vault's StudyDeck folder (after every Granola sync, after
// filing a note, and every 30 minutes). This card shows what it has done, copies on demand, and connects a vault.
import { $, ago, api, esc, plural } from "./core.js";
import { icon } from "./icons.js";

const OB = { status: null, busy: false, error: "" };

export async function refreshObsidian() {
  const r = await api("/api/obsidian");
  if (r.ok) OB.status = r.data;
  renderObsidian();
}

export function renderObsidian() {
  const el = $("obsidianCard");
  const s = OB.status;
  if (!el || !s) return;
  const err = OB.error ? `<p class="mt-1.5 text-red-700 dark:text-bad">${esc(OB.error)}</p>` : "";
  if (!s.on) {
    el.innerHTML = `<div class="flex items-center gap-2 text-sm font-semibold"><span class="h-2 w-2 rounded-full bg-slate-300"></span>Obsidian</div>
      <p class="mt-1 opacity-80">Copy every recorded lecture into your vault, one folder per class.</p>
      <form data-obsidian-form class="mt-2 space-y-1.5">
        <input data-obsidian-vault value="${esc(s.suggested ?? "")}" placeholder="Vault folder, e.g. /Users/you/Notes" class="w-full rounded-lg border border-slate-200 bg-transparent px-2 py-1.5 font-mono text-[11px] dark:border-white/15" />
        <input data-obsidian-folder value="StudyDeck" placeholder="Folder inside the vault" class="w-full rounded-lg border border-slate-200 bg-transparent px-2 py-1.5 font-mono text-[11px] dark:border-white/15" />
        <button class="sd-btn !min-h-9 w-full text-xs" ${OB.busy ? "disabled" : ""}>Connect Obsidian</button></form>${err}`;
    return;
  }
  const l = s.last;
  const line = !s.found ? "The vault folder can't be found." : l?.error ? `Last copy failed: ${l.error}` : l ? `${plural(l.total ?? 0, "lecture")} copied · last check ${ago(l.at)}` : "Not copied yet";
  el.innerHTML = `<div class="flex items-center justify-between gap-2"><div class="flex items-center gap-2 text-sm font-semibold"><span class="h-2 w-2 rounded-full ${s.found && !l?.error ? "bg-emerald-500" : "bg-amber-500"}"></span>Obsidian</div>
      <button data-obsidian-off class="text-[10px] font-semibold opacity-50 hover:opacity-100">Disconnect</button></div>
    <p class="mt-1 opacity-80">${esc(line)}</p>
    <p class="mt-0.5 truncate font-mono text-[10.5px] opacity-60" title="${esc(s.folder)}">${esc(s.vaultName)} / ${esc(s.folder)}</p>
    <button data-obsidian-copy class="sd-btn-ghost mt-2 !min-h-9 w-full text-xs" ${OB.busy ? "disabled" : ""}>${icon("redo")} Copy new lectures now</button>${err}`;
}

export function init() {
  document.addEventListener("click", async (e) => {
    if (e.target.closest("[data-obsidian-copy]")) {
      OB.busy = true; OB.error = ""; renderObsidian();
      const r = await api("/api/obsidian/copy", "POST", {});
      OB.busy = false;
      if (!r.ok) OB.error = r.data.error || "Couldn't copy.";
      return refreshObsidian();
    }
    if (e.target.closest("[data-obsidian-off]")) {
      await api("/api/obsidian", "POST", { off: true });
      return refreshObsidian();
    }
  });
  document.addEventListener("submit", async (e) => {
    if (!e.target.closest("[data-obsidian-form]")) return;
    e.preventDefault();
    const vault = e.target.querySelector("[data-obsidian-vault]").value.trim();
    const folder = e.target.querySelector("[data-obsidian-folder]").value.trim();
    OB.busy = true; OB.error = ""; renderObsidian();
    const r = await api("/api/obsidian", "POST", { vault, folder });
    OB.busy = false;
    if (!r.ok) OB.error = r.data.error || "Couldn't connect.";
    refreshObsidian();
  });
  // the class menu shows it: refresh whenever the menu opens
  document.getElementById("scopeBtn")?.addEventListener("click", () => refreshObsidian());
  refreshObsidian();
}
