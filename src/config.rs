use std::collections::HashMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::Deserialize;

/// 配置文件解析出来的东西。模板原样存，不解释 `<path>`（那是 `02` 的事）。
#[derive(Debug, Deserialize)]
pub struct Config {
    pub commands: HashMap<String, String>,
    pub paths: Vec<String>,
}

#[derive(Debug)]
pub enum ConfigError {
    /// 配置文件不在
    Missing(PathBuf),
    /// 打不开 / 读不出
    Read { path: PathBuf, source: io::Error },
    /// TOML 语法或形状不对
    Parse { path: PathBuf, source: toml::de::Error },
}

impl std::fmt::Display for ConfigError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ConfigError::Missing(path) => write!(f, "config file not found: {}", path.display()),
            ConfigError::Read { path, source } => {
                write!(f, "cannot read config file {}: {source}", path.display())
            }
            ConfigError::Parse { path, source } => {
                write!(f, "cannot parse config file {}: {source}", path.display())
            }
        }
    }
}

impl std::error::Error for ConfigError {}

/// `explicit` 来自 `--config`；为 None 时用默认位置。
pub fn load(explicit: Option<&Path>) -> Result<Config, ConfigError> {
    let path = match explicit {
        Some(path) => path.to_path_buf(),
        None => default_path(),
    };

    let text = match fs::read_to_string(&path) {
        Ok(text) => text,
        Err(source) if source.kind() == io::ErrorKind::NotFound => {
            return Err(ConfigError::Missing(path));
        }
        Err(source) => return Err(ConfigError::Read { path, source }),
    };

    toml::from_str(&text).map_err(|source| ConfigError::Parse { path, source })
}

/// 默认位置：可执行文件同目录的 `config.toml`。
///
/// 平台差异（将来改成 unix 的位置）收在这一个函数里。
fn default_path() -> PathBuf {
    // current_exe 只在"OS 说不清自己进程的位置"时失败，没有合理的退路，直接停。
    let exe = std::env::current_exe().expect("cannot locate our own executable");
    let dir = exe
        .parent()
        .expect("an executable path should have a parent directory");
    dir.join("config.toml")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write_temp_config(test: &str, text: &str) -> PathBuf {
        let path = std::env::temp_dir().join(format!("cap-config-{test}.toml"));
        fs::write(&path, text).expect("write temp config");
        path
    }

    #[test]
    fn parses_commands_and_paths() {
        let path = write_temp_config(
            "parses",
            "paths = ['D:\\a', 'D:\\b']\n\n[commands]\nee = 'explorer <path>'\n",
        );

        let config = load(Some(&path)).expect("config should load");

        assert_eq!(config.paths, vec![r"D:\a", r"D:\b"]);
        assert_eq!(
            config.commands.get("ee").map(String::as_str),
            Some("explorer <path>")
        );

        fs::remove_file(path).expect("remove temp config");
    }

    #[test]
    fn missing_file_is_reported_as_missing() {
        let path = std::env::temp_dir().join("cap-config-missing.toml");
        let _ = fs::remove_file(&path);

        match load(Some(&path)) {
            Err(ConfigError::Missing(reported)) => assert_eq!(reported, path),
            other => panic!("expected Missing, got {other:?}"),
        }
    }

    #[test]
    fn bad_toml_is_reported_as_parse_error() {
        let path = write_temp_config("bad", "paths = [\n");

        match load(Some(&path)) {
            Err(ConfigError::Parse { .. }) => {}
            other => panic!("expected Parse, got {other:?}"),
        }

        fs::remove_file(path).expect("remove temp config");
    }
}
