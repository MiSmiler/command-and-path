import { useEffect, useRef, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";

const ZOOM_STORAGE_KEY = "cap.webviewZoom";
const DEFAULT_ZOOM = 1.0;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.0;
const ZOOM_STEP = 0.1;
const BADGE_DURATION_MS = 1200;

function clampZoom(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, rounded));
}

function readSavedZoom(): number {
  try {
    const raw = window.localStorage.getItem(ZOOM_STORAGE_KEY);
    if (raw === null) return DEFAULT_ZOOM;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_ZOOM;
    return clampZoom(parsed);
  } catch {
    return DEFAULT_ZOOM;
  }
}

function saveZoom(scale: number): void {
  try {
    window.localStorage.setItem(ZOOM_STORAGE_KEY, String(scale));
  } catch {
    // Ignore storage quota or access errors.
  }
}

function applyWebviewZoom(scale: number): void {
  try {
    void getCurrentWebview().setZoom(scale).catch(() => {
      // Ignore when running outside Tauri webview (e.g. plain Vite browser dev).
    });
  } catch {
    // Ignore when Tauri runtime internals are unavailable.
  }
}

export function useWebviewZoom(): string | null {
  const zoomRef = useRef<number>(readSavedZoom());
  const badgeTimerRef = useRef<number | null>(null);
  const [zoomBadge, setZoomBadge] = useState<string | null>(null);

  useEffect(() => {
    applyWebviewZoom(zoomRef.current);

    function handleKeyDown(event: KeyboardEvent) {
      const isCtrlOnly = event.ctrlKey && !event.altKey && !event.metaKey;
      if (!isCtrlOnly) return;

      let nextZoom: number | null = null;
      if (event.key === "+" || event.key === "=") {
        nextZoom = clampZoom(zoomRef.current + ZOOM_STEP);
      } else if (event.key === "-") {
        nextZoom = clampZoom(zoomRef.current - ZOOM_STEP);
      } else if (event.key === "0") {
        nextZoom = DEFAULT_ZOOM;
      }

      if (nextZoom === null) return;

      event.preventDefault();
      zoomRef.current = nextZoom;
      saveZoom(nextZoom);
      applyWebviewZoom(nextZoom);

      setZoomBadge(`${Math.round(nextZoom * 100)}%`);
      if (badgeTimerRef.current !== null) {
        window.clearTimeout(badgeTimerRef.current);
      }
      badgeTimerRef.current = window.setTimeout(() => {
        setZoomBadge(null);
      }, BADGE_DURATION_MS);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (badgeTimerRef.current !== null) {
        window.clearTimeout(badgeTimerRef.current);
      }
    };
  }, []);

  return zoomBadge;
}
