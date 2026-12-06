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

Build and package the Tauri desktop app (outputs installers and binaries under `target/release/bundle/`):

```bash
pnpm tauri build
```

Build only the frontend assets:

```bash
pnpm build
```

Build the `cap` CLI binary in release mode:

```bash
cargo build --release -p cap-cli
```
