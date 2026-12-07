import { Minus, Monitor, Moon, Plus, RotateCcw, Sun } from "lucide-react";
import type { ThemeMode } from "../types";
import {
  DEFAULT_ZOOM,
  MAX_ZOOM,
  MIN_ZOOM,
  ZOOM_STEP,
  clampZoom,
} from "../useWebviewZoom";

interface SettingsViewProps {
  theme: ThemeMode;
  zoom: number;
  onThemeChange: (theme: ThemeMode) => void;
  onZoomChange: (zoom: number) => void;
}

const THEME_OPTIONS: { value: ThemeMode; label: string; icon: typeof Monitor }[] = [
  { value: "system", label: "跟随系统", icon: Monitor },
  { value: "light", label: "浅色", icon: Sun },
  { value: "dark", label: "深色", icon: Moon },
];

export function SettingsView({
  theme,
  zoom,
  onThemeChange,
  onZoomChange,
}: SettingsViewProps) {
  const zoomPercent = Math.round(zoom * 100);
  const canZoomOut = zoom > MIN_ZOOM + 0.001;
  const canZoomIn = zoom < MAX_ZOOM - 0.001;
  const isDefaultZoom = Math.abs(zoom - DEFAULT_ZOOM) < 0.001;

  return (
    <div className="mx-auto max-w-md space-y-5 px-2 py-3">
      <section className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mb-3">
          <h2 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">主题</h2>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            切换界面与窗口标题栏的明暗外观
          </p>
        </div>

        <div
          role="radiogroup"
          aria-label="主题模式"
          className="grid grid-cols-3 gap-1.5 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-950"
        >
          {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
            const isActive = theme === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={isActive}
                onClick={() => onThemeChange(value)}
                className={
                  isActive
                    ? "inline-flex items-center justify-center gap-1.5 rounded-md bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-900 shadow-xs transition dark:bg-zinc-800 dark:text-zinc-100"
                    : "inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                }
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">界面缩放</h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              范围 50% – 200%，也可用 Ctrl + / - / 0 快捷调整
            </p>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="inline-flex items-center rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-700 dark:bg-zinc-950">
            <button
              type="button"
              disabled={!canZoomOut}
              onClick={() => onZoomChange(clampZoom(zoom - ZOOM_STEP))}
              title="缩小"
              aria-label="缩小"
              className="rounded-md p-1.5 text-zinc-700 transition hover:bg-zinc-200/70 disabled:cursor-not-allowed disabled:opacity-35 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>

            <span className="min-w-14 text-center font-mono text-xs font-medium text-zinc-800 dark:text-zinc-100">
              {zoomPercent}%
            </span>

            <button
              type="button"
              disabled={!canZoomIn}
              onClick={() => onZoomChange(clampZoom(zoom + ZOOM_STEP))}
              title="放大"
              aria-label="放大"
              className="rounded-md p-1.5 text-zinc-700 transition hover:bg-zinc-200/70 disabled:cursor-not-allowed disabled:opacity-35 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            disabled={isDefaultZoom}
            onClick={() => onZoomChange(DEFAULT_ZOOM)}
            className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>重置</span>
          </button>
        </div>
      </section>
    </div>
  );
}
