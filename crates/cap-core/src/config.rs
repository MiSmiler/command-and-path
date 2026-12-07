use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

pub const DEFAULT_COMMAND_ALIAS: &str = "ee";
pub const DEFAULT_COMMAND_TEMPLATE: &str = "explorer.exe <path>";
pub const DEFAULT_ZOOM: f64 = 1.0;
pub const MIN_ZOOM: f64 = 0.5;
pub const MAX_ZOOM: f64 = 2.0;
const CONFIG_DIR_NAME: &str = ".command-and-path";
const CONFIG_FILE_NAME: &str = "config.toml";

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    #[default]
    System,
    Light,
    Dark,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct UiConfig {
    #[serde(default)]
    pub theme: Theme,
    #[serde(default = "default_zoom")]
    pub zoom: f64,
}

fn default_zoom() -> f64 {
    DEFAULT_ZOOM
}

impl Default for UiConfig {
    fn default() -> Self {
        Self {
            theme: Theme::System,
            zoom: DEFAULT_ZOOM,
        }
    }
}

/// Clamp a zoom scale factor to `[0.5, 2.0]` rounded to one decimal place.
pub fn clamp_zoom(value: f64) -> f64 {
    if !value.is_finite() {
        return DEFAULT_ZOOM;
    }
    let rounded = (value * 10.0).round() / 10.0;
    rounded.clamp(MIN_ZOOM, MAX_ZOOM)
}

/// One quick-access directory entry paired with its bound command aliases.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PathItem {
    pub path: String,
    #[serde(default = "default_item_commands")]
    pub commands: Vec<String>,
}

fn default_item_commands() -> Vec<String> {
    vec![DEFAULT_COMMAND_ALIAS.to_string()]
}

/// The parsed config file. Command templates are kept verbatim; `<path>` is
/// interpreted by `resolve` or `exec`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Config {
    #[serde(default)]
    pub ui: UiConfig,
    #[serde(default)]
    pub commands: BTreeMap<String, String>,
    #[serde(default)]
    pub items: Vec<PathItem>,
    /// Legacy CLI format (`paths = [...]`), accepted on read so existing CLI
    /// configs keep working without migration.
    #[serde(default, skip_serializing)]
    pub paths: Vec<String>,
}

impl Config {
    pub fn default_config() -> Self {
        let mut commands = BTreeMap::new();
        commands.insert(
            DEFAULT_COMMAND_ALIAS.to_string(),
            DEFAULT_COMMAND_TEMPLATE.to_string(),
        );
        Self {
            ui: UiConfig::default(),
            commands,
            items: Vec::new(),
            paths: Vec::new(),
        }
    }

    /// Return all paths in config order, preferring `[[items]]` over legacy `paths`.
    pub fn all_paths(&self) -> Vec<&str> {
        if !self.items.is_empty() {
            return self.items.iter().map(|item| item.path.as_str()).collect();
        }
        self.paths.iter().map(String::as_str).collect()
    }

    /// Promote legacy `paths` into `items` when a config only defines `paths`.
    fn migrate_legacy_paths(&mut self) {
        if !self.items.is_empty() || self.paths.is_empty() {
            return;
        }
        let legacy = std::mem::take(&mut self.paths);
        for raw in legacy {
            let Some(normalized) = normalize_path(&raw) else {
                continue;
            };
            if self.find_duplicate(&normalized, None).is_some() {
                continue;
            }
            self.items.push(PathItem {
                path: normalized,
                commands: default_item_commands(),
            });
        }
    }

    /// Sort items by case-insensitive natural lexicographical order.
    pub fn sort_items(&mut self) {
        self.items
            .sort_by(|a, b| natural_cmp_ignore_case(&a.path, &b.path));
    }

    /// Add a new path item using the default command and keep items sorted.
    pub fn add_item(&mut self, raw_path: &str) -> Result<usize, MutationError> {
        let normalized = normalize_path(raw_path).ok_or(MutationError::EmptyPath)?;
        if let Some(existing_index) = self.find_duplicate(&normalized, None) {
            return Err(MutationError::DuplicatePath {
                existing_index,
                path: normalized,
            });
        }

        let target_key = dedup_key(&normalized);
        self.items.push(PathItem {
            path: normalized,
            commands: default_item_commands(),
        });
        self.sort_items();

        let inserted_index = self
            .items
            .iter()
            .position(|item| dedup_key(&item.path) == target_key)
            .unwrap_or(self.items.len() - 1);
        Ok(inserted_index)
    }

    /// Update the path of an existing item while preserving its commands, then re-sort.
    pub fn update_item(&mut self, index: usize, raw_path: &str) -> Result<(), MutationError> {
        if index >= self.items.len() {
            return Err(MutationError::IndexOutOfBounds { index });
        }
        let normalized = normalize_path(raw_path).ok_or(MutationError::EmptyPath)?;
        if let Some(existing_index) = self.find_duplicate(&normalized, Some(index)) {
            return Err(MutationError::DuplicatePath {
                existing_index,
                path: normalized,
            });
        }

        self.items[index].path = normalized;
        self.sort_items();
        Ok(())
    }

    /// Remove the item at `index`.
    pub fn remove_item(&mut self, index: usize) -> Result<(), MutationError> {
        if index >= self.items.len() {
            return Err(MutationError::IndexOutOfBounds { index });
        }
        self.items.remove(index);
        Ok(())
    }

    /// Update GUI preferences (`theme` and/or `zoom`).
    pub fn update_ui(&mut self, theme: Option<Theme>, zoom: Option<f64>) {
        if let Some(next_theme) = theme {
            self.ui.theme = next_theme;
        }
        if let Some(next_zoom) = zoom {
            self.ui.zoom = clamp_zoom(next_zoom);
        }
    }

    fn find_duplicate(&self, normalized: &str, ignore_index: Option<usize>) -> Option<usize> {
        let candidate_key = dedup_key(normalized);
        self.items.iter().enumerate().find_map(|(idx, item)| {
            if ignore_index == Some(idx) {
                return None;
            }
            let existing = normalize_path(&item.path).unwrap_or_else(|| item.path.clone());
            (dedup_key(&existing) == candidate_key).then_some(idx)
        })
    }
}

#[derive(Debug, PartialEq, Eq)]
pub enum MutationError {
    EmptyPath,
    DuplicatePath { existing_index: usize, path: String },
    IndexOutOfBounds { index: usize },
}

impl std::fmt::Display for MutationError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            MutationError::EmptyPath => write!(f, "path cannot be empty"),
            MutationError::DuplicatePath { path, .. } => {
                write!(f, "path already exists: {path}")
            }
            MutationError::IndexOutOfBounds { index } => {
                write!(f, "item index out of bounds: {index}")
            }
        }
    }
}

impl std::error::Error for MutationError {}

#[derive(Debug)]
pub enum Error {
    HomeDirUnavailable,
    Missing(PathBuf),
    Read { path: PathBuf, source: io::Error },
    Write { path: PathBuf, source: io::Error },
    Parse { path: PathBuf, source: toml::de::Error },
    Serialize { source: toml::ser::Error },
}

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Error::HomeDirUnavailable => write!(f, "cannot determine user home directory"),
            Error::Missing(path) => write!(f, "config file not found: {}", path.display()),
            Error::Read { path, source } => {
                write!(f, "cannot read config file {}: {source}", path.display())
            }
            Error::Write { path, source } => {
                write!(f, "cannot write config file {}: {source}", path.display())
            }
            Error::Parse { path, source } => {
                write!(f, "cannot parse config file {}: {source}", path.display())
            }
            Error::Serialize { source } => {
                write!(f, "cannot serialize config: {source}")
            }
        }
    }
}

impl std::error::Error for Error {}

/// Default config location: `~/.command-and-path/config.toml`.
pub fn default_path() -> Result<PathBuf, Error> {
    let home = home_dir().ok_or(Error::HomeDirUnavailable)?;
    Ok(home.join(CONFIG_DIR_NAME).join(CONFIG_FILE_NAME))
}

fn home_dir() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        std::env::var_os("USERPROFILE")
            .or_else(|| std::env::var_os("HOME"))
            .map(PathBuf::from)
    }
    #[cfg(not(windows))]
    {
        std::env::var_os("HOME").map(PathBuf::from)
    }
}

/// Load config strictly; returns `Error::Missing` if the file does not exist.
pub fn load(explicit: Option<&Path>) -> Result<Config, Error> {
    let path = resolve_config_path(explicit)?;
    let mut config = read_from_path(&path)?;
    config.ui.zoom = clamp_zoom(config.ui.zoom);
    config.sort_items();
    Ok(config)
}

/// Load config or create the default config file on first launch.
pub fn load_or_init(explicit: Option<&Path>) -> Result<(PathBuf, Config), Error> {
    let path = resolve_config_path(explicit)?;
    match read_from_path(&path) {
        Ok(mut config) => {
            config.ui.zoom = clamp_zoom(config.ui.zoom);
            config.migrate_legacy_paths();
            config.sort_items();
            Ok((path, config))
        }
        Err(Error::Missing(_)) => {
            let config = Config::default_config();
            save(&path, &config)?;
            Ok((path, config))
        }
        Err(other) => Err(other),
    }
}

/// Persist config to disk as pretty TOML, creating parent directories if needed.
pub fn save(path: &Path, config: &Config) -> Result<(), Error> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|source| Error::Write {
            path: path.to_path_buf(),
            source,
        })?;
    }

    let serialized = toml::to_string_pretty(config).map_err(|source| Error::Serialize { source })?;
    fs::write(path, serialized).map_err(|source| Error::Write {
        path: path.to_path_buf(),
        source,
    })
}

fn resolve_config_path(explicit: Option<&Path>) -> Result<PathBuf, Error> {
    match explicit {
        Some(path) => Ok(path.to_path_buf()),
        None => default_path(),
    }
}

fn read_from_path(path: &Path) -> Result<Config, Error> {
    let text = match fs::read_to_string(path) {
        Ok(text) => text,
        Err(source) if source.kind() == io::ErrorKind::NotFound => {
            return Err(Error::Missing(path.to_path_buf()));
        }
        Err(source) => {
            return Err(Error::Read {
                path: path.to_path_buf(),
                source,
            });
        }
    };

    toml::from_str(&text).map_err(|source| Error::Parse {
        path: path.to_path_buf(),
        source,
    })
}

/// Clean pasted input and unify separators to `/`.
///
/// Why `/` instead of Windows `\`: forward slashes are universal across platforms,
/// avoid backslash escaping noise in TOML configs and CLI arguments, and remain
/// accepted by virtually all Windows APIs and tools. Only `explorer.exe` requires
/// `\`, which `exec::launch_explorer` converts at launch time.
///
/// Strips surrounding whitespace and matching double quotes (Windows Explorer
/// "Copy as path" wraps paths in quotes), converts `\` to `/`, collapses
/// redundant slashes (preserving leading UNC `//`), uppercases Windows drive
/// letters (`e:/...` -> `E:/...`), and trims trailing `/` except on root paths
/// (`/` or `C:/`).
pub fn normalize_path(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    let unquoted = trimmed
        .strip_prefix('"')
        .and_then(|inner| inner.strip_suffix('"'))
        .unwrap_or(trimmed)
        .trim();

    if unquoted.is_empty() {
        return None;
    }

    let slashes = unquoted.replace('\\', "/");
    let collapsed = uppercase_drive_letter(&collapse_slashes(&slashes));

    if is_bare_drive(&collapsed) {
        return Some(format!("{collapsed}/"));
    }
    if is_root_path(&collapsed) {
        return Some(collapsed);
    }

    let cleaned = collapsed.trim_end_matches('/');
    if cleaned.is_empty() {
        return Some("/".to_string());
    }
    if is_bare_drive(cleaned) {
        return Some(format!("{cleaned}/"));
    }
    Some(cleaned.to_string())
}

fn uppercase_drive_letter(path: &str) -> String {
    let bytes = path.as_bytes();
    let has_drive_prefix = bytes.len() >= 2
        && bytes[0].is_ascii_lowercase()
        && bytes[1] == b':'
        && (bytes.len() == 2 || bytes[2] == b'/');
    if !has_drive_prefix {
        return path.to_string();
    }

    let mut result = String::with_capacity(path.len());
    result.push((bytes[0] as char).to_ascii_uppercase());
    result.push_str(&path[1..]);
    result
}

fn collapse_slashes(input: &str) -> String {
    let is_unc = input.starts_with("//");
    let mut result = String::with_capacity(input.len());
    let mut prev_slash = false;

    for (idx, ch) in input.chars().enumerate() {
        if ch == '/' {
            if is_unc && idx < 2 {
                result.push(ch);
                prev_slash = true;
                continue;
            }
            if !prev_slash {
                result.push(ch);
                prev_slash = true;
            }
        } else {
            result.push(ch);
            prev_slash = false;
        }
    }

    result
}

fn is_bare_drive(path: &str) -> bool {
    let bytes = path.as_bytes();
    bytes.len() == 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':'
}

fn is_root_path(path: &str) -> bool {
    if path == "/" {
        return true;
    }
    let bytes = path.as_bytes();
    bytes.len() == 3 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' && bytes[2] == b'/'
}

fn dedup_key(normalized: &str) -> String {
    #[cfg(windows)]
    {
        normalized.to_lowercase()
    }
    #[cfg(not(windows))]
    {
        normalized.to_string()
    }
}

/// Compare two strings using case-insensitive natural order (`a2` < `a10`),
/// falling back to exact lexicographical order for deterministic tie-breaking.
pub fn natural_cmp_ignore_case(a: &str, b: &str) -> std::cmp::Ordering {
    use std::cmp::Ordering;

    let mut a_rest = a;
    let mut b_rest = b;

    while !a_rest.is_empty() && !b_rest.is_empty() {
        let a_is_digit = a_rest.as_bytes()[0].is_ascii_digit();
        let b_is_digit = b_rest.as_bytes()[0].is_ascii_digit();

        if a_is_digit && b_is_digit {
            let (a_num, a_tail) = split_leading_digits(a_rest);
            let (b_num, b_tail) = split_leading_digits(b_rest);
            let ord = compare_numeric_runs(a_num, b_num);
            if ord != Ordering::Equal {
                return ord;
            }
            a_rest = a_tail;
            b_rest = b_tail;
            continue;
        }

        let mut a_chars = a_rest.chars();
        let mut b_chars = b_rest.chars();
        let a_ch = a_chars.next().unwrap();
        let b_ch = b_chars.next().unwrap();

        let ord = a_ch.to_lowercase().cmp(b_ch.to_lowercase());
        if ord != Ordering::Equal {
            return ord;
        }
        a_rest = a_chars.as_str();
        b_rest = b_chars.as_str();
    }

    a_rest.len().cmp(&b_rest.len()).then_with(|| a.cmp(b))
}

fn split_leading_digits(s: &str) -> (&str, &str) {
    let end = s
        .find(|ch: char| !ch.is_ascii_digit())
        .unwrap_or(s.len());
    s.split_at(end)
}

fn compare_numeric_runs(a: &str, b: &str) -> std::cmp::Ordering {
    let a_trimmed = a.trim_start_matches('0');
    let b_trimmed = b.trim_start_matches('0');

    a_trimmed
        .len()
        .cmp(&b_trimmed.len())
        .then_with(|| a_trimmed.cmp(b_trimmed))
        .then_with(|| a.len().cmp(&b.len()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write_temp_config(test: &str, text: &str) -> PathBuf {
        let path = std::env::temp_dir().join(format!("cap-core-config-{test}.toml"));
        fs::write(&path, text).expect("write temp config");
        path
    }

    #[test]
    fn parses_legacy_paths_and_commands() {
        let path = write_temp_config(
            "legacy",
            "paths = ['D:\\a', 'D:\\b']\n\n[commands]\nee = 'explorer <path>'\n",
        );

        let config = load(Some(&path)).expect("config should load");
        assert_eq!(config.all_paths(), vec![r"D:\a", r"D:\b"]);
        assert_eq!(
            config.commands.get("ee").map(String::as_str),
            Some("explorer <path>")
        );

        fs::remove_file(path).expect("remove temp config");
    }

    #[test]
    fn load_or_init_creates_default_config_when_missing() {
        let path = std::env::temp_dir().join("cap-core-config-init-missing.toml");
        let _ = fs::remove_file(&path);

        let (resolved, config) = load_or_init(Some(&path)).expect("should init");
        assert_eq!(resolved, path);
        assert!(path.exists());
        assert_eq!(
            config.commands.get(DEFAULT_COMMAND_ALIAS).map(String::as_str),
            Some(DEFAULT_COMMAND_TEMPLATE)
        );
        assert!(config.items.is_empty());

        fs::remove_file(path).expect("remove temp config");
    }

    #[test]
    fn normalizes_quotes_backslashes_and_trailing_slashes() {
        assert_eq!(
            normalize_path(r#"  "D:\02_proj\mismiler\command-and-path\"  "#).as_deref(),
            Some("D:/02_proj/mismiler/command-and-path")
        );
        assert_eq!(normalize_path(r"d:\").as_deref(), Some("D:/"));
        assert_eq!(normalize_path("d:").as_deref(), Some("D:/"));
        assert_eq!(normalize_path(r"e:\02_proj\ai-fun").as_deref(), Some("E:/02_proj/ai-fun"));
        assert_eq!(normalize_path(r"\\server\share\dir\").as_deref(), Some("//server/share/dir"));
        assert_eq!(normalize_path("   \"\"  "), None);
    }

    #[test]
    fn prevents_duplicate_paths_after_normalization() {
        let mut config = Config::default_config();
        let idx = config.add_item(r"D:\Proj\App\").expect("first add");
        assert_eq!(idx, 0);
        assert_eq!(config.items[0].path, "D:/Proj/App");

        let dup = config.add_item("D:/Proj/App");
        assert_eq!(
            dup,
            Err(MutationError::DuplicatePath {
                existing_index: 0,
                path: "D:/Proj/App".to_string(),
            })
        );

        #[cfg(windows)]
        {
            let case_dup = config.add_item(r"d:\proj\app");
            assert_eq!(
                case_dup,
                Err(MutationError::DuplicatePath {
                    existing_index: 0,
                    path: "D:/proj/app".to_string(),
                })
            );
        }
    }

    #[test]
    fn crud_keeps_case_insensitive_natural_order() {
        let mut config = Config::default_config();
        config.add_item("D:/item10").unwrap();
        config.add_item("D:/Item2").unwrap();
        config.add_item("D:/b").unwrap();
        config.add_item("D:/a").unwrap();

        assert_eq!(
            config.all_paths(),
            vec!["D:/a", "D:/b", "D:/Item2", "D:/item10"]
        );

        config.update_item(3, r"D:\alpha\").unwrap();
        assert_eq!(
            config.all_paths(),
            vec!["D:/a", "D:/alpha", "D:/b", "D:/Item2"]
        );

        config.remove_item(1).unwrap();
        assert_eq!(config.all_paths(), vec!["D:/a", "D:/b", "D:/Item2"]);
    }

    #[test]
    fn missing_file_is_reported_as_missing() {
        let path = std::env::temp_dir().join("cap-core-config-missing.toml");
        let _ = fs::remove_file(&path);

        match load(Some(&path)) {
            Err(Error::Missing(reported)) => assert_eq!(reported, path),
            other => panic!("expected Missing, got {other:?}"),
        }
    }

    #[test]
    fn ui_config_defaults_and_clamps_zoom() {
        let mut config = Config::default_config();
        assert_eq!(config.ui.theme, Theme::System);
        assert_eq!(config.ui.zoom, 1.0);

        config.update_ui(Some(Theme::Dark), Some(2.7));
        assert_eq!(config.ui.theme, Theme::Dark);
        assert_eq!(config.ui.zoom, 2.0);

        config.update_ui(None, Some(0.1));
        assert_eq!(config.ui.theme, Theme::Dark);
        assert_eq!(config.ui.zoom, 0.5);

        assert_eq!(clamp_zoom(f64::NAN), 1.0);
        assert_eq!(clamp_zoom(1.15), 1.2);
    }

    #[test]
    fn bad_toml_is_reported_as_parse_error() {
        let path = write_temp_config("bad", "paths = [\n");

        match load(Some(&path)) {
            Err(Error::Parse { .. }) => {}
            other => panic!("expected Parse, got {other:?}"),
        }

        fs::remove_file(path).expect("remove temp config");
    }
}
