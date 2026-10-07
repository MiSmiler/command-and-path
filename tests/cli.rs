use std::fs;
use std::process::Command;

const BIN: &str = env!("CARGO_BIN_EXE_command-and-path");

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
fn exp_prints_the_composed_command() {
    let path = write_config(
        "exp",
        "paths = ['D:\\02_proj\\mismiler\\command-and-path']\n\n[commands]\nee = 'explorer <path>'\n",
    );

    let output = Command::new(BIN)
        .args(["--config", path.to_str().unwrap(), "--exp", "ee mis path"])
        .output()
        .unwrap();

    fs::remove_file(&path).unwrap();
    assert!(output.status.success());
    assert_eq!(
        String::from_utf8(output.stdout).unwrap().trim(),
        r#"explorer "D:\02_proj\mismiler\command-and-path""#
    );
}

#[test]
fn exp_with_no_match_exits_nonzero() {
    let path = write_config("exp-nomatch", "paths = ['D:\\a']\n\n[commands]\nee = 'explorer <path>'\n");

    let status = Command::new(BIN)
        .args(["--config", path.to_str().unwrap(), "--exp", "ee zzz"])
        .status()
        .unwrap();

    fs::remove_file(&path).unwrap();
    assert!(!status.success());
}
