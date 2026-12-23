# command-and-path

A Windows launcher for frequently used folders. Open a folder in File Explorer or run a saved command on it from the desktop app or the `cap` CLI.

<img src="assets/preview.png" alt="Command and Path showing a folder tree with edit, code, and term commands" width="480">

## Usage

In the desktop app, browse the folder tree and click a command next to a folder to run it.

From the terminal, use a command alias followed by keywords from the path. For example, with `edit` configured as `code <path>`:

```sh
cap --expr "edit snippets"
cap --expr "edit projects snippets"
```

The first command opens the first saved path containing `snippets` in VS Code. The second narrows the search to paths containing both `projects` and `snippets`. Matching is case-insensitive and follows configuration order.

## Development

Requires Node.js, pnpm, Rust, and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

```sh
pnpm install                       # Install dependencies
pnpm tauri dev                     # Run the desktop app in development mode
cargo test --workspace             # Run Rust tests

pnpm tauri build                   # Build the app and installers
pnpm tauri build --no-bundle       # Build the app without installers
cargo build --release -p cap-cli   # Build the cap CLI
```
