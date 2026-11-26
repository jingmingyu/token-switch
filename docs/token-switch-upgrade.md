# Token Switch upstream upgrade

This branch uses CC Switch v4.0.42 (`aa4a8c63365d1d3ed2eb27872a7da6a0709d0629`) as its base. The original MIT license and upstream history remain in the repository.

- Token Switch keeps `com.tokenswitch.desktop`, the `tokenswitch://` scheme, and `~/.token-switch/token-switch.db`. The app can still parse pasted `ccswitch://` links without registering that scheme with the OS.
- The database upgrades from schema 11 to 28. Back up the entire `~/.token-switch` directory before first launch, and quit the app before taking the backup. Rolling back the binary alone does not downgrade the database.
- The account menu lives at the bottom of the sidebar. The existing TokenHub provider IDs, sign-in state, sync logs, and per-user notification history/cursors keep their storage keys.
- Added TokenHub protocol mappings for Grok Build, Pi, Kimi, DeepSeek Harness, MiniMax Code, Oh My Pi, and WorkBuddy. Antigravity, GitHub Copilot CLI, and CodeBuddy remain available through the upstream UI, but are not auto-populated by TokenHub.
- Sync adds rows without activating them. Client file writes on existing rows continue through the upstream provider API. A matching ID owned by a manual provider is not overwritten.
- Official CC Switch release automation is disabled for the fork. Local macOS testing can build a bundle with `pnpm tauri build --bundles app`; it does not prepare a signed updater release.

## Local checks

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm run typecheck
corepack pnpm test:unit
corepack pnpm run build:renderer
cargo check --manifest-path src-tauri/Cargo.toml --locked --tests
cargo test --manifest-path src-tauri/Cargo.toml --locked --lib tokenhub_
```

For an upgrade rehearsal on an existing schema-11 database, run the opt-in
`tokenhub_v3_db_readonly_rehearsal` test with `-- --ignored` and set
`TOKEN_SWITCH_V3_DB` to the database path. It opens the file read-only, runs
migrations in memory, and does not print credentials.
