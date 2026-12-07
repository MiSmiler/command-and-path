import { useEffect, useRef, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";

export const DEFAULT_ZOOM = 1.0;
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 2.0;
export const ZOOM_STEP = 0.1;
const BADGE_DURATION_MS = 1200;

export function clampZoom(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, rounded));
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

export function useWebviewZoom(
  zoom: number,
  onZoomChange: (nextZoom: number) => void
): string | null {
  const zoomRef = useRef<number>(zoom);
  const onZoomChangeRef = useRef(onZoomChange);
  const badgeTimerRef = useRef<number | null>(null);
  const [zoomBadge, setZoomBadge] = useState<string | null>(null);

  zoomRef.current = zoom;
  onZoomChangeRef.current = onZoomChange;

  useEffect(() => {
    applyWebviewZoom(clampZoom(zoom));
  }, [zoom]);

  useEffect(() => {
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
      applyWebviewZoom(nextZoom);
      onZoomChangeRef.current(nextZoom);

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
