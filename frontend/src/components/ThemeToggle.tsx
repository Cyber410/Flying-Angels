import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import "./Theme.css";

// Read the selected theme, falling back to the device preference on first visit.
function currentTheme() {
  return document.documentElement.dataset.theme === "dark";
}

// Keep appearance local to this device; account sessions and data stay untouched.
export default function ThemeToggle() {
  const [dark, setDark] = useState(currentTheme);
  useEffect(() => {
    const sync = () => setDark(currentTheme());
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const followDevice = () => {
      let preference: string | null = null;
      try { preference = localStorage.getItem("fa-theme"); } catch { /* Storage may be unavailable. */ }
      if (!preference) document.documentElement.dataset.theme = media.matches ? "dark" : "light";
      sync();
    };
    const syncStorage = (event: StorageEvent) => {
      if (event.key === "fa-theme" || event.key === null) {
        document.documentElement.dataset.theme = event.newValue === "dark" || (!event.newValue && media.matches) ? "dark" : "light";
        sync();
      }
    };
    media.addEventListener("change", followDevice);
    window.addEventListener("storage", syncStorage);
    followDevice();
    return () => { media.removeEventListener("change", followDevice); window.removeEventListener("storage", syncStorage); };
  }, []);

  // Apply the theme immediately and remember an explicit selection when possible.
  function toggle() {
    const next = !dark;
    document.documentElement.dataset.theme = next ? "dark" : "light";
    setDark(next);
    try { localStorage.setItem("fa-theme", next ? "dark" : "light"); } catch { /* The current page can still switch themes. */ }
  }

  return <button className="theme-toggle" type="button" onClick={toggle} aria-label="Dark mode" aria-pressed={dark} title={dark ? "Switch to light mode" : "Switch to dark mode"}>
    {dark ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}<span>{dark ? "Light" : "Dark"}</span>
  </button>;
}
