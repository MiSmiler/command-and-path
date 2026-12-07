export type ThemeMode = "system" | "light" | "dark";

export interface UiSettings {
  theme: ThemeMode;
  zoom: number;
}

export interface PathItemView {
  path: string;
  commands: string[];
  exists: boolean;
}

export interface AppViewState {
  configPath: string;
  ui: UiSettings;
  commands: Record<string, string>;
  items: PathItemView[];
}

export interface ApiError {
  code:
    | "empty_path"
    | "duplicate_path"
    | "index_out_of_bounds"
    | "config_error"
    | "unknown_command"
    | "path_not_found"
    | "not_a_directory"
    | "spawn_failed";
  message: string;
  existingIndex?: number;
}
