import { useEffect } from "react";
import type { ThemeMode } from "./types";

function applyDocumentTheme(isDark: boolean): void {
  const root = document.documentElement;
  root.classList.toggle("dark", isDark);
  root.style.colorScheme = isDark ? "dark" : "light";
}

export function useTheme(theme: ThemeMode): void {
  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

    function sync() {
      const isDark = theme === "dark" || (theme === "system" && mediaQuery.matches);
      applyDocumentTheme(isDark);
    }

    sync();

    if (theme !== "system") return;
    mediaQuery.addEventListener("change", sync);
    return () => mediaQuery.removeEventListener("change", sync);
  }, [theme]);
}
