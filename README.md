# command-and-path

Quick-access desktop launcher and CLI for binding commands to frequently used directory paths.

## Development

Install frontend dependencies:

```bash
pnpm install
```

Run the Tauri desktop app in development mode:

```bash
pnpm tauri dev
```

Run Rust unit and integration tests:

```bash
cargo test --workspace
```

## Build & Packaging

Build and package the Tauri desktop app (outputs installers under `target/release/bundle/` and the executable at `target/release/command-and-path-gui.exe`):

```bash
pnpm tauri build
```

Build only the release desktop executable without generating installers (outputs `target/release/command-and-path-gui.exe`):

```bash
pnpm tauri build --no-bundle
```

Build only the frontend assets:

```bash
pnpm build
```

Build the `cap` CLI binary in release mode (outputs `target/release/cap.exe`):

```bash
cargo build --release -p cap-cli
```
