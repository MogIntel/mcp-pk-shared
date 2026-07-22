# Shared CI workflow templates

Consumers copy these on scaffold. `workflow-drift-check` hashes committed
workflows on every PR — mismatch is CI red. Cadence: per-PR.

## Files

- `test.yml` — MCP-flavour test workflow. Matrix on Node 22 LTS, drift-check as
  the first `run:` step, then `npm install --ignore-scripts`, `lint`,
  `typecheck`, `test:unit`. Sets `NPM_CONFIG_IGNORE_SCRIPTS=true` at job level.
- `publish.yml` — MCP-flavour publish workflow. Triggers on `v*.*.*` tag,
  asserts `publish-otp: required` on the `@mogintel/*` scope before publishing,
  publishes with `--provenance`. Requires `NPM_TOKEN` + `NPM_HW_OTP` secrets.
- `test.nokar.yml`, `publish.nokar.yml` — Nokar-flavour placeholders. Story 1.11
  owns the real content; Story 1.1 stubs the file names so the drift check has
  a target.

## Contract

Consumer repos copy the appropriate `{flavour}.yml` file into
`.github/workflows/{test,publish}.yml`. The `test.yml` first step is
`npx workflow-drift-check`, which hashes the committed workflow files against
these templates and exits non-zero on mismatch (drift = CI red).

**Cadence: per-PR** (decided per test-design §3 NFR clarification item 1). A
nightly cadence would leak drift into main; per-PR blocks at review time.

## Symlink prohibition

Per AD-2, workflow files are **committed files, not symlinks**. `checkDrift`
treats symlinks as drift (exit code 1) even if the symlink target hashes
identically to the template. This prevents a rogue swap where the committed
"file" is silently redirected to an attacker-controlled path.

## Exit codes

- 0 — every committed workflow matches its template hash-for-hash.
- 1 — one or more workflows drifted (list printed to stderr).
- 2 — a template file is missing from `scripts/workflow-templates/` (means
  the `@mogintel/mcp-pk-shared` install is broken).
