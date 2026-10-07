use std::io;
use std::process::{Command, ExitStatus};

/// PowerShell 7. Not `powershell` (5.1); 5.1 does not know `&&`.
const SHELL: &str = "pwsh";

/// Run one composed command through the shell, inheriting the terminal.
pub fn run(command: &str) -> io::Result<ExitStatus> {
    Command::new(SHELL).args(["-Command", command]).status()
}
