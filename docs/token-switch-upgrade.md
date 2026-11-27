# Token Switch upstream upgrade

This branch uses CC Switch v4.0.42 (`aa4a8c63365d1d3ed2eb27872a7da6a0709d0629`) as its base. The original MIT license and upstream history remain in the repository.

- Token Switch keeps `com.tokenswitch.desktop`, the `tokenswitch://` scheme, and `~/.token-switch/token-switch.db`. The app can still parse pasted `ccswitch://` links without registering that scheme with the OS.
- The database upgrades from schema 11 to 28. Back up the entire `~/.token-switch` directory before first launch, and quit the app before taking the backup. Rolling back the binary alone does not downgrade the database.
- The account menu lives at the bottom of the sidebar. The existing TokenHub provider IDs, sign-in state, sync logs, and per-user notification history/cursors keep their storage keys.
- Added TokenHub protocol mappings for Grok Build, Pi, Kimi, DeepSeek Harness, MiniMax Code, Oh My Pi, and WorkBuddy. Antigravity, GitHub Copilot CLI, and CodeBuddy remain available through the upstream UI, but are not auto-populated by TokenHub.
- Sync adds rows without activating them. Client file writes on existing rows continue through the upstream provider API. A matching ID owned by a manual provider is not overwritten.
- TokenHub sync keeps one provider per subscription and protocol accepted by each client. The provider contains only models that declare that protocol. On the first refresh, existing model-specific cards are merged into a surviving card, preferring the current provider and preserving its model when still available. Cards referenced by another active configuration are retained rather than silently removed. The model count opens the subscription's model list; clients with a single configured model can select their default there.
- Official CC Switch release automation remains disabled. Local macOS testing can build an app with `corepack pnpm tauri build --bundles app` without an updater key.

## Release signing

The desktop updater checks Token Hub at `/api/token-switch/latest.json`, using
the public key bundled in `src-tauri/tauri.conf.json`. Keep the matching
private key exclusively in the build environment, outside both repositories.

```sh
TAURI_SIGNING_PRIVATE_KEY="$HOME/.tauri/token-switch.key" corepack pnpm run build:release --bundles app,dmg
```

Set the app version before building a release. The release build also creates
the macOS `.app.tar.gz` updater and matching `.sig`. In Token Hub, publish the
`.dmg` as the manual installer and the archive plus signature as the in-app
update. Apple code signing and notarization for external DMG distribution are
separate from Tauri updater signing. Installed apps that still trust the old
public key must first install a build containing the new key manually.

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
