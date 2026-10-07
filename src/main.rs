mod config;

use std::path::PathBuf;
use std::process;

fn main() {
    let explicit = config_arg();

    if let Err(error) = config::load(explicit.as_deref()) {
        eprintln!("{error}");
        process::exit(1);
    }
    // 目前没人消费这份配置；`02` / `03` 接上
}

/// 从命令行读 `--config <path>`，没有就 None。
fn config_arg() -> Option<PathBuf> {
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        if arg == "--config" {
            return args.next().map(PathBuf::from);
        }
    }
    None
}
