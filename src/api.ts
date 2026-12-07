import { invoke } from "@tauri-apps/api/core";
import type { ApiError, AppViewState, ThemeMode } from "./types";

export function parseApiError(err: unknown): ApiError {
  if (typeof err === "object" && err !== null && "code" in err && "message" in err) {
    return err as ApiError;
  }
  return {
    code: "config_error",
    message: typeof err === "string" ? err : String(err),
  };
}

export function getState(): Promise<AppViewState> {
  return invoke<AppViewState>("get_state");
}

export function addItem(path: string): Promise<AppViewState> {
  return invoke<AppViewState>("add_item", { path });
}

export function updateItem(index: number, path: string): Promise<AppViewState> {
  return invoke<AppViewState>("update_item", { index, path });
}

export function removeItem(index: number): Promise<AppViewState> {
  return invoke<AppViewState>("remove_item", { index });
}

export function updateUiSettings(patch: {
  theme?: ThemeMode;
  zoom?: number;
}): Promise<AppViewState> {
  return invoke<AppViewState>("update_ui_settings", patch);
}

export function openPath(path: string): Promise<void> {
  return invoke<void>("open_path", { path });
}

export function runCommand(index: number, alias: string): Promise<void> {
  return invoke<void>("run_command", { index, alias });
}
