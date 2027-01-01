window.BIBLEMARROW_ROOT = document.currentScript.dataset.root;
try {
  document.documentElement.dataset.theme = localStorage.getItem("biblemarrow-theme") || "light";
} catch {
  // The page already defaults to light when storage is unavailable.
}
