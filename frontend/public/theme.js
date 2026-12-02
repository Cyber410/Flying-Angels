// Apply appearance before React and styles paint, including when storage is blocked.
try {
  var faTheme = localStorage.getItem("fa-theme");
  document.documentElement.dataset.theme = faTheme === "dark" || (faTheme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
} catch (_) {
  document.documentElement.dataset.theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
