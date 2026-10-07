mod config;
mod core;

use std::path::PathBuf;
use std::process;

fn main() {
    let cli = match parse_args() {
        Ok(cli) => cli,
        Err(message) => {
            eprintln!("{message}");
            process::exit(1);
        }
    };

    let config = match config::load(cli.config.as_deref()) {
        Ok(config) => config,
        Err(error) => {
            eprintln!("{error}");
            process::exit(1);
        }
    };

    let Some(expression) = cli.expression else {
        return;
    };

    match core::resolve(&config, &expression) {
        Ok(resolved) => match resolved.command {
            Some(command) => println!("{command}"),
            None => {
                eprintln!("no matching path");
                process::exit(1);
            }
        },
        Err(error) => {
            eprintln!("{error}");
            process::exit(1);
        }
    }
}

/// Command-line arguments.
struct Cli {
    config: Option<PathBuf>,
    expression: Option<String>,
}

/// Hand-written parsing of `--config <path>` and `--exp <expression>`.
fn parse_args() -> Result<Cli, String> {
    let mut cli = Cli {
        config: None,
        expression: None,
    };
    let mut args = std::env::args().skip(1);

    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--config" => {
                cli.config = Some(PathBuf::from(args.next().ok_or("--config needs a path")?));
            }
            "--exp" => {
                cli.expression = Some(args.next().ok_or("--exp needs an expression")?);
            }
            other => return Err(format!("unexpected argument: {other}")),
        }
    }

    Ok(cli)
}
