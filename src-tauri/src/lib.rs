use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use cap_core::config::{self, Config, MutationError, Theme, UiConfig};
use cap_core::exec::{self, LaunchError};
use serde::Serialize;
use tauri::{Manager, State};

struct AppState {
    config_path: PathBuf,
    config: Mutex<Config>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ItemView {
    path: String,
    commands: Vec<String>,
    exists: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct AppViewState {
    config_path: String,
    ui: UiConfig,
    commands: BTreeMap<String, String>,
    items: Vec<ItemView>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ApiError {
    code: &'static str,
    message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    existing_index: Option<usize>,
}

impl ApiError {
    fn from_mutation(err: MutationError) -> Self {
        match err {
            MutationError::EmptyPath => Self {
                code: "empty_path",
                message: "Path cannot be empty".to_string(),
                existing_index: None,
            },
            MutationError::DuplicatePath {
                existing_index,
                path,
            } => Self {
                code: "duplicate_path",
                message: format!("Path already exists: {path}"),
                existing_index: Some(existing_index),
            },
            MutationError::IndexOutOfBounds { index } => Self {
                code: "index_out_of_bounds",
                message: format!("Item index out of bounds: {index}"),
                existing_index: None,
            },
        }
    }

    fn from_config(err: config::Error) -> Self {
        Self {
            code: "config_error",
            message: err.to_string(),
            existing_index: None,
        }
    }

    fn from_launch(err: LaunchError) -> Self {
        let code = match err {
            LaunchError::PathNotFound(_) => "path_not_found",
            LaunchError::NotADirectory(_) => "not_a_directory",
            LaunchError::Spawn { .. } => "spawn_failed",
        };
        Self {
            code,
            message: err.to_string(),
            existing_index: None,
        }
    }
}

fn build_view(config_path: &Path, config: &Config) -> AppViewState {
    let items = config
        .items
        .iter()
        .map(|item| ItemView {
            path: item.path.clone(),
            commands: item.commands.clone(),
            exists: Path::new(&item.path).is_dir(),
        })
        .collect();

    AppViewState {
        config_path: config_path.to_string_lossy().replace('\\', "/"),
        ui: config.ui.clone(),
        commands: config.commands.clone(),
        items,
    }
}

fn save_and_view(state: &AppState, config: &Config) -> Result<AppViewState, ApiError> {
    config::save(&state.config_path, config).map_err(ApiError::from_config)?;
    Ok(build_view(&state.config_path, config))
}

#[tauri::command]
fn get_state(state: State<'_, AppState>) -> Result<AppViewState, ApiError> {
    let config = state.config.lock().expect("config lock poisoned");
    Ok(build_view(&state.config_path, &config))
}

#[tauri::command]
fn add_item(path: String, state: State<'_, AppState>) -> Result<AppViewState, ApiError> {
    let mut config = state.config.lock().expect("config lock poisoned");
    config.add_item(&path).map_err(ApiError::from_mutation)?;
    save_and_view(&state, &config)
}

#[tauri::command]
fn update_item(
    index: usize,
    path: String,
    state: State<'_, AppState>,
) -> Result<AppViewState, ApiError> {
    let mut config = state.config.lock().expect("config lock poisoned");
    config
        .update_item(index, &path)
        .map_err(ApiError::from_mutation)?;
    save_and_view(&state, &config)
}

#[tauri::command]
fn remove_item(index: usize, state: State<'_, AppState>) -> Result<AppViewState, ApiError> {
    let mut config = state.config.lock().expect("config lock poisoned");
    config
        .remove_item(index)
        .map_err(ApiError::from_mutation)?;
    save_and_view(&state, &config)
}

fn apply_window_theme(window: &tauri::WebviewWindow, theme: Theme) {
    let target = match theme {
        Theme::System => None,
        Theme::Light => Some(tauri::Theme::Light),
        Theme::Dark => Some(tauri::Theme::Dark),
    };
    let _ = window.set_theme(target);
}

#[tauri::command]
fn update_ui_settings(
    theme: Option<Theme>,
    zoom: Option<f64>,
    window: tauri::WebviewWindow,
    state: State<'_, AppState>,
) -> Result<AppViewState, ApiError> {
    let mut config = state.config.lock().expect("config lock poisoned");
    config.update_ui(theme, zoom);
    if theme.is_some() {
        apply_window_theme(&window, config.ui.theme);
    }
    save_and_view(&state, &config)
}

#[tauri::command]
fn open_path(path: String, state: State<'_, AppState>) -> Result<(), ApiError> {
    let template = {
        let config = state.config.lock().expect("config lock poisoned");
        config
            .commands
            .get(config::DEFAULT_COMMAND_ALIAS)
            .cloned()
            .unwrap_or_else(|| config::DEFAULT_COMMAND_TEMPLATE.to_string())
    };

    exec::launch_for_path(&template, &path).map_err(ApiError::from_launch)
}

#[tauri::command]
fn run_command(
    index: usize,
    alias: String,
    state: State<'_, AppState>,
) -> Result<(), ApiError> {
    let (path, template) = {
        let config = state.config.lock().expect("config lock poisoned");
        let item = config.items.get(index).ok_or(ApiError {
            code: "index_out_of_bounds",
            message: format!("Item index out of bounds: {index}"),
            existing_index: None,
        })?;
        let template = config
            .commands
            .get(&alias)
            .cloned()
            .ok_or_else(|| ApiError {
                code: "unknown_command",
                message: format!("Unknown command alias: {alias}"),
                existing_index: None,
            })?;
        (item.path.clone(), template)
    };

    exec::launch_for_path(&template, &path).map_err(ApiError::from_launch)
}

fn parse_explicit_config_arg() -> Option<PathBuf> {
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        if arg == "--config" {
            return args.next().map(PathBuf::from);
        }
    }
    None
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let explicit_config = parse_explicit_config_arg();
    let (config_path, config) =
        config::load_or_init(explicit_config.as_deref()).expect("failed to load or initialize config");

    let initial_theme = config.ui.theme;

    tauri::Builder::default()
        .setup(move |app| {
            if let Some(window) = app.get_webview_window("main") {
                apply_window_theme(&window, initial_theme);
            }
            Ok(())
        })
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .manage(AppState {
            config_path,
            config: Mutex::new(config),
        })
        .invoke_handler(tauri::generate_handler![
            get_state,
            add_item,
            update_item,
            remove_item,
            update_ui_settings,
            open_path,
            run_command,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
