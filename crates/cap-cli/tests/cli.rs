use std::fs;
use std::process::Command;

const BIN: &str = env!("CARGO_BIN_EXE_cap");

fn write_config(test: &str, text: &str) -> std::path::PathBuf {
    let path = std::env::temp_dir().join(format!("cap-cli-{test}.toml"));
    fs::write(&path, text).unwrap();
    path
}

#[test]
fn good_config_exits_zero() {
    let path = write_config("good", "paths = []\n\n[commands]\nee = 'explorer <path>'\n");

    let status = Command::new(BIN)
        .args(["--config", path.to_str().unwrap()])
        .status()
        .unwrap();

    fs::remove_file(&path).unwrap();
    assert!(status.success());
}

#[test]
fn missing_config_exits_nonzero() {
    let path = std::env::temp_dir().join("cap-cli-missing.toml");
    let _ = fs::remove_file(&path);

    let status = Command::new(BIN)
        .args(["--config", path.to_str().unwrap()])
        .status()
        .unwrap();

    assert!(!status.success());
}

#[test]
fn expr_prints_and_runs_the_composed_command() {
    let path = write_config(
        "expr-run",
        "paths = ['hello']\n\n[commands]\nhi = 'echo <path>'\n",
    );

    let output = Command::new(BIN)
        .args(["--config", path.to_str().unwrap(), "--expr", "hi hello"])
        .output()
        .unwrap();

    fs::remove_file(&path).unwrap();
    assert!(output.status.success());

    let stdout = String::from_utf8(output.stdout).unwrap();
    assert!(stdout.contains(r#"echo "hello""#), "stdout: {stdout}");
    assert!(stdout.lines().any(|line| line == "hello"), "stdout: {stdout}");
}

#[test]
fn expr_with_no_match_exits_nonzero_without_running() {
    let path = write_config(
        "expr-nomatch",
        "paths = ['D:\\a']\n\n[commands]\nee = 'explorer <path>'\n",
    );

    let status = Command::new(BIN)
        .args(["--config", path.to_str().unwrap(), "--expr", "ee zzz"])
        .status()
        .unwrap();

    fs::remove_file(&path).unwrap();
    assert!(!status.success());
}
