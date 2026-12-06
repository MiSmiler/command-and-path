use std::io;
use std::path::Path;
use std::process::{Command, ExitStatus};

use crate::resolve;

/// PowerShell 7. Not `powershell` (5.1); 5.1 does not know `&&`.
const SHELL: &str = "pwsh";

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug)]
pub enum LaunchError {
    PathNotFound(String),
    NotADirectory(String),
    Spawn { command: String, source: io::Error },
}

impl std::fmt::Display for LaunchError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            LaunchError::PathNotFound(path) => write!(f, "path does not exist: {path}"),
            LaunchError::NotADirectory(path) => write!(f, "path is not a directory: {path}"),
            LaunchError::Spawn { command, source } => {
                write!(f, "failed to launch `{command}`: {source}")
            }
        }
    }
}

impl std::error::Error for LaunchError {}

/// Run one composed command through the shell, inheriting the terminal (CLI path).
pub fn run(command: &str) -> io::Result<ExitStatus> {
    Command::new(SHELL).args(["-Command", command]).status()
}

/// Launch a command template for a directory path without blocking the GUI or
/// flashing a console window.
pub fn launch_for_path(template: &str, path: &str) -> Result<(), LaunchError> {
    let fs_path = Path::new(path);
    if !fs_path.exists() {
        return Err(LaunchError::PathNotFound(path.to_string()));
    }
    if !fs_path.is_dir() {
        return Err(LaunchError::NotADirectory(path.to_string()));
    }

    if is_explorer_template(template) {
        return launch_explorer(path);
    }

    let composed = resolve::fill(template, path);
    launch_detached_shell(&composed)
}

fn is_explorer_template(template: &str) -> bool {
    let normalized = template.trim().to_ascii_lowercase();
    normalized == "explorer.exe <path>" || normalized == "explorer <path>"
}

fn launch_explorer(path: &str) -> Result<(), LaunchError> {
    // Windows `explorer.exe` rejects forward slashes in its CLI argument, so we
    // translate stored `/` separators to `\` strictly at invocation time.
    let native_path = path.replace('/', "\\");
    let mut cmd = Command::new("explorer.exe");
    cmd.arg(&native_path);
    apply_no_window(&mut cmd);
    cmd.spawn().map(|_| ()).map_err(|source| LaunchError::Spawn {
        command: format!("explorer.exe {native_path}"),
        source,
    })
}

fn launch_detached_shell(composed: &str) -> Result<(), LaunchError> {
    #[cfg(windows)]
    let mut cmd = {
        let mut c = Command::new(SHELL);
        c.args(["-NoProfile", "-Command", composed]);
        c
    };

    #[cfg(not(windows))]
    let mut cmd = {
        let mut c = Command::new("sh");
        c.args(["-c", composed]);
        c
    };

    apply_no_window(&mut cmd);
    cmd.spawn().map(|_| ()).map_err(|source| LaunchError::Spawn {
        command: composed.to_string(),
        source,
    })
}

fn apply_no_window(cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    {
        let _ = cmd;
    }
}
