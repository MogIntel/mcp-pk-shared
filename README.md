# @mogintel/mcp-pk-shared

Shared Pakistan-Stack library: error taxonomy, token codec, canonical types, idempotency store, health-check helpers, and shared CI workflow templates. Consumed by every `@mogintel/mcp-*` provider MCP and by `mogintel/nokar`. **Not** an MCP server — no tools registered here.

## Install

```
npm install @mogintel/mcp-pk-shared
```

## Quick start

```ts
// Story 1.2 populates this quick-start with real re-exports (errors, tokens, types).
// At Story 1.1 scaffold time, only the workflow-templates + drift-check are useful.
export {};
```

## Tool surface

Shared library — no tools. See `@mogintel/mcp-jazzcash`, `@mogintel/mcp-easypaisa`, `@mogintel/mcp-tcs-courier`, `@mogintel/mcp-daraz-seller` for provider tools.

## Auth setup

Not applicable — this package holds no auth code of its own. Provider MCPs load credentials via the Doppler `nokar-prod-<provider>` scope; see each provider MCP's README.

## Error semantics

Story 1.2 lands the canonical `PakStackError` taxonomy in `src/errors.ts`. Until then, `src/index.ts` re-exports nothing.

## Tier model

See `mogintel/nokar/ARCHITECTURE-SPINE.md` §AD-3 — every MCP tool declares `T1_READ | T2_WRITE_CONFIRM | T3_HUMAN_ONLY` in its `manifest.json`; the facade enforces the tier at call time, not the MCP.

## Rate limits

Not applicable — this is a client-side library.

## Sandbox vs prod toggle

Not applicable — no runtime.

## CONTRIBUTING

Auth-critical paths (`src/tokens.ts`, `src/errors.ts`, `src/auth.ts`, `scripts/workflow-templates/**`, `scripts/forbidden-calls.txt`) require code-owner review from `@mogintel/security` + `@yahya`. See `.github/CODEOWNERS`.

## Licence (MIT)

See [LICENSE](./LICENSE).

## Commercial CTA

Unaffiliated community wrapper around public APIs. Commercial support and hosted operator console available via MogIntel — contact `hi@mogintel.com`.
