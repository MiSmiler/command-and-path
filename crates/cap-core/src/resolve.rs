use crate::config::Config;

const PLACEHOLDER: &str = "<path>";

/// The outcome of resolving one expression.
#[derive(Debug)]
pub struct Resolved {
    /// Matching paths, in config order.
    pub candidates: Vec<String>,
    /// The command built from the first candidate; `None` when a path is
    /// required but nothing matched.
    pub command: Option<String>,
}

#[derive(Debug)]
pub enum Error {
    EmptyInput,
    UnknownAlias(String),
    TooManyPlaceholders { alias: String },
    PathNotAccepted { alias: String },
}

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Error::EmptyInput => write!(f, "empty input"),
            Error::UnknownAlias(alias) => write!(f, "unknown command alias: {alias}"),
            Error::TooManyPlaceholders { alias } => {
                write!(
                    f,
                    "command `{alias}` has more than one {PLACEHOLDER} placeholder"
                )
            }
            Error::PathNotAccepted { alias } => {
                write!(f, "command `{alias}` does not take a path")
            }
        }
    }
}

impl std::error::Error for Error {}

/// Split the input, match paths, and build the command.
pub fn resolve(config: &Config, expression: &str) -> Result<Resolved, Error> {
    let (alias, query) = split(expression)?;
    let template = config
        .commands
        .get(alias)
        .ok_or_else(|| Error::UnknownAlias(alias.to_string()))?;

    match placeholder_count(template) {
        0 if !query.is_empty() => Err(Error::PathNotAccepted {
            alias: alias.to_string(),
        }),
        0 => Ok(Resolved {
            candidates: Vec::new(),
            command: Some(template.clone()),
        }),
        1 => {
            let paths = config.all_paths();
            let matches = matching(&paths, query);
            let command = matches.first().map(|path| fill(template, path));
            Ok(Resolved {
                candidates: matches.into_iter().map(str::to_string).collect(),
                command,
            })
        }
        _ => Err(Error::TooManyPlaceholders {
            alias: alias.to_string(),
        }),
    }
}

fn split(expression: &str) -> Result<(&str, &str), Error> {
    let expression = expression.trim();
    let mut parts = expression.splitn(2, char::is_whitespace);

    let alias = parts
        .next()
        .filter(|alias| !alias.is_empty())
        .ok_or(Error::EmptyInput)?;
    let query = parts.next().unwrap_or("").trim();

    Ok((alias, query))
}

fn matching<'a>(paths: &[&'a str], query: &str) -> Vec<&'a str> {
    let tokens: Vec<String> = query.split_whitespace().map(str::to_lowercase).collect();

    paths
        .iter()
        .copied()
        .filter(|path| {
            let lowered = path.to_lowercase();
            tokens.iter().all(|token| lowered.contains(token.as_str()))
        })
        .collect()
}

fn placeholder_count(template: &str) -> usize {
    template.matches(PLACEHOLDER).count()
}

pub fn fill(template: &str, path: &str) -> String {
    template.replace(PLACEHOLDER, &format!("\"{path}\""))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;

    fn config() -> Config {
        Config {
            ui: Default::default(),
            commands: BTreeMap::from([
                ("ee".to_string(), "explorer <path>".to_string()),
                ("gst".to_string(), "git -C <path> status".to_string()),
                ("np".to_string(), "notepad".to_string()),
                ("bad".to_string(), "<path> and <path>".to_string()),
            ]),
            items: Vec::new(),
            paths: vec![
                r"D:\02_proj\mismiler\command-and-path".to_string(),
                r"D:\02_proj\mismiler".to_string(),
                r"C:\other".to_string(),
            ],
        }
    }

    #[test]
    fn splits_alias_and_query_and_composes() {
        let resolved = resolve(&config(), "ee mis path").expect("should resolve");

        assert_eq!(
            resolved.candidates,
            vec![r"D:\02_proj\mismiler\command-and-path"]
        );
        assert_eq!(
            resolved.command.as_deref(),
            Some(r#"explorer "D:\02_proj\mismiler\command-and-path""#)
        );
    }

    #[test]
    fn tokens_match_regardless_of_order_and_case() {
        for expression in ["ee mis path", "ee path mis", "ee MIS PATH"] {
            let resolved = resolve(&config(), expression).expect("should resolve");
            assert_eq!(
                resolved.candidates,
                vec![r"D:\02_proj\mismiler\command-and-path"],
                "expression: {expression}"
            );
        }
    }

    #[test]
    fn empty_query_keeps_every_path_and_uses_the_first() {
        let resolved = resolve(&config(), "ee").expect("should resolve");

        assert_eq!(resolved.candidates.len(), 3);
        assert_eq!(
            resolved.command.as_deref(),
            Some(r#"explorer "D:\02_proj\mismiler\command-and-path""#)
        );
    }

    #[test]
    fn no_match_yields_no_candidates_and_no_command() {
        let resolved = resolve(&config(), "ee zzz").expect("should resolve");

        assert!(resolved.candidates.is_empty());
        assert_eq!(resolved.command, None);
    }

    #[test]
    fn unknown_alias_is_an_error() {
        match resolve(&config(), "nope x") {
            Err(Error::UnknownAlias(alias)) => assert_eq!(alias, "nope"),
            other => panic!("expected UnknownAlias, got {other:?}"),
        }
    }

    #[test]
    fn empty_input_is_an_error() {
        match resolve(&config(), "   ") {
            Err(Error::EmptyInput) => {}
            other => panic!("expected EmptyInput, got {other:?}"),
        }
    }

    #[test]
    fn template_without_placeholder_ignores_the_path_only_when_query_is_empty() {
        let resolved = resolve(&config(), "np").expect("should resolve");
        assert!(resolved.candidates.is_empty());
        assert_eq!(resolved.command.as_deref(), Some("notepad"));

        match resolve(&config(), "np foo") {
            Err(Error::PathNotAccepted { alias }) => assert_eq!(alias, "np"),
            other => panic!("expected PathNotAccepted, got {other:?}"),
        }
    }

    #[test]
    fn two_placeholders_are_an_error() {
        match resolve(&config(), "bad x") {
            Err(Error::TooManyPlaceholders { alias }) => assert_eq!(alias, "bad"),
            other => panic!("expected TooManyPlaceholders, got {other:?}"),
        }
    }
}
