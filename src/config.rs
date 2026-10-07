use std::collections::HashMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::Deserialize;

/// The parsed config file. Templates are kept verbatim; `<path>` is not
/// interpreted here (that belongs to the core logic).
#[derive(Debug, Deserialize)]
pub struct Config {
    pub commands: HashMap<String, String>,
    pub paths: Vec<String>,
}

#[derive(Debug)]
pub enum Error {
    /// The config file does not exist.
    Missing(PathBuf),
    /// The file could not be opened or read.
    Read { path: PathBuf, source: io::Error },
    /// The TOML is malformed or has the wrong shape.
    Parse { path: PathBuf, source: toml::de::Error },
}

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Error::Missing(path) => write!(f, "config file not found: {}", path.display()),
            Error::Read { path, source } => {
                write!(f, "cannot read config file {}: {source}", path.display())
            }
            Error::Parse { path, source } => {
                write!(f, "cannot parse config file {}: {source}", path.display())
            }
        }
    }
}

impl std::error::Error for Error {}

/// `explicit` comes from `--config`; `None` falls back to the default location.
pub fn load(explicit: Option<&Path>) -> Result<Config, Error> {
    let path = match explicit {
        Some(path) => path.to_path_buf(),
        None => default_path(),
    };

    let text = match fs::read_to_string(&path) {
        Ok(text) => text,
        Err(source) if source.kind() == io::ErrorKind::NotFound => {
            return Err(Error::Missing(path));
        }
        Err(source) => return Err(Error::Read { path, source }),
    };

    toml::from_str(&text).map_err(|source| Error::Parse { path, source })
}

/// Default location: `config.toml` next to the executable.
///
/// Platform differences (a unix location, say) belong in this one function.
fn default_path() -> PathBuf {
    // `current_exe` only fails when the OS cannot describe its own process;
    // there is no sensible fallback, so we stop.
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
            Err(Error::Missing(reported)) => assert_eq!(reported, path),
            other => panic!("expected Missing, got {other:?}"),
        }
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
