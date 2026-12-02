// Apply the theme before first paint to avoid a flash. Night study (dark) is the default;
// a light choice already saved in this browser is kept.
let theme = null;
try { theme = localStorage.getItem("theme"); } catch {}
if (theme !== "light") document.documentElement.classList.add("dark");
