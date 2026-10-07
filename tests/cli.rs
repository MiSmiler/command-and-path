use std::fs;
use std::process::Command;

const BIN: &str = env!("CARGO_BIN_EXE_command-and-path");

#[test]
fn good_config_exits_zero() {
    let path = std::env::temp_dir().join("cap-cli-good.toml");
    fs::write(&path, "paths = []\n\n[commands]\nee = 'explorer <path>'\n").unwrap();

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
