// @mogintel/mcp-pk-shared — `idempotency` module (Story 1.2, AC10 / AD-11, AD-21).
//
// Canonical idempotency-key derivation + the dedupe-table schema SHAPE (type only, no DB code).
// Reuses the ONE canonical-JSON serializer + SHA-256 helper from `tokens` (AC7 keeps the serializer
// single-sourced) so every layer derives identical keys and cannot drift.

import { canonicalJsonStringify, sha256Hex } from './tokens';

/**
 * Derive a stable, deterministic idempotency key from an entity, an operation, and any number of
 * positional parts. Equal inputs → equal key; ANY drift in ANY part → a different key. The parts are
 * canonicalised (recursive key-sort, byte-stable) before hashing, so object part order is irrelevant.
 *
 * This is the generic PRIMITIVE. The runtime CONVENTION that uses it (AD-11) is:
 *   - `${order_ref}::${tool_name}` for `order_ref`-bearing tools;
 *   - `sha256(canonicalJson(params))` fallback for `order_ref`-less tools.
 * ⚠️ Production dedupe keys on the QUALIFIED tool name `{mcp_id}.{tool_name}` (AD-21, `SPINE:220`,
 * e.g. `mcp-jazzcash.create_payment_link`), superseding the bare `tool_name`.
 */
export function idempotencyKey(entity: string, operation: string, ...parts: unknown[]): string {
  return sha256Hex(canonicalJsonStringify({ entity, operation, parts }));
}

/**
 * Schema SHAPE of the `mcp_idempotency` dedupe table (24h window, keyed on
 * `(tool_name, idempotency_key)`). TYPE ONLY — the table, its migration, and any DB access live in a
 * consumer/Story-3 concern. Ship the shape so consumers type their rows consistently.
 */
export interface McpIdempotencyRow {
  /** Qualified tool name `{mcp_id}.{tool_name}` (AD-21). */
  tool_name: string;
  /** The derived idempotency key. */
  idempotency_key: string;
  /** ISO-8601 timestamp the row was first written; consumer expires rows after the 24h window. */
  created_at: string;
}

/** The dedupe window, in hours (documentation constant for consumers; enforcement is DB-side). */
export const IDEMPOTENCY_WINDOW_HOURS = 24;
