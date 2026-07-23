// @mogintel/mcp-pk-shared — `types` module (Story 1.2, AC3 / AD-3, AD-5, AD-8, AD-17, AD-18, AD-23).
//
// Canonical contract TYPES that every MCP and Nokar import. This module holds shapes only —
// no business logic, no DB code, no provider code (AD-13 "exactly five modules"). The only
// runtime value here is `TIER_REGISTRY` (the type-level tool→tier map, shipped empty) and the
// `ManifestSchema` Zod validator. Providers populate their own local `TIER_REGISTRY` per repo.

import { z } from 'zod';

/**
 * Canonical tool-tier enum (AD-5 `SPINE:124`, AD-17 `SPINE:196`).
 *
 * ⚠️ These are the ONLY tool tiers. `T0` is a WhatsApp messaging-capacity tier (AD-27) — a
 * different axis entirely — and must NOT appear here. The `'T1'/'T2'/'T3'` shorthand used in
 * prose/adapters maps 1:1 onto these values; the manifest emitter owns that mapping.
 */
export const TOOL_TIERS = ['T1_READ', 'T2_WRITE_CONFIRM', 'T3_HUMAN_ONLY'] as const;
export type ToolTier = (typeof TOOL_TIERS)[number];

/**
 * The trust root ships the TYPE of the tool→tier map, empty. Each provider populates its own
 * local `TIER_REGISTRY.toolTierMap` per repo (AD-3) — no real tools land in the shared root.
 */
export const TIER_REGISTRY: {
  readonly TIERS: readonly ToolTier[];
  readonly toolTierMap: Record<string, ToolTier>;
} = {
  TIERS: TOOL_TIERS,
  toolTierMap: {},
};

/**
 * Scope envelope injected by the agent runtime into every outbound tool call (AD-8, `SPINE:142`).
 * `customer_phone` comes from Conversation context — never LLM-sourced; handlers reject any explicit
 * per-customer arg that mismatches the envelope with `SCOPE_VIOLATION` (enforced by MCP handlers,
 * NOT this library — keep distinct from token-side `TOKEN_SCOPE_MISMATCH`).
 *
 * `conversation_id` / `customer_phone` are optional so a scope can exist pre-conversation.
 */
export interface ScopeEnvelope {
  install_id: string;
  conversation_id?: string;
  customer_phone?: string;
}

/**
 * Correlation context threaded through a request (AD-23, `SPINE:232`).
 * `request_id` is a UUIDv7 string minted at the inbound edge (typed as `string` here).
 */
export interface CorrelationContext {
  install_id: string;
  conversation_id?: string;
  turn_id?: string;
  request_id: string;
}

/**
 * Append-only audit-chain row shape (AD-24 / AD-18). This is the TYPE only — the writer helper,
 * the `nokar-audit-writer` Postgres role, and the `pg_advisory_xact_lock` serial-writer logic are
 * Story 1.3. The shape aligns to the Story 1.3 `audit_chain` migration of record (test-design
 * `1.3-INT-002`), NOT the older 7-field spine ERD `audit_log`. Coordinate with the 1.3 author so
 * this type and the migration land consistent (AD-18 ordering, story Open Question 6).
 */
export interface AuditLogRow {
  id: string;
  prev_hash: string;
  hash: string;
  domain: string;
  actor_type: string;
  actor_id: string;
  action: string;
  subject_type: string;
  subject_id: string;
  params_hash: string;
  outcome: string;
  /** ISO-8601 timestamp. */
  occurred_at: string;
}

/**
 * Zod schema for a published MCP manifest (AD-22 return-schema discipline). Kept intentionally
 * permissive on `tools` — each provider narrows its own tool descriptors; the shared root only
 * asserts the manifest envelope.
 */
export const ManifestSchema = z.object({
  name: z.string(),
  version: z.string(),
  spec_version: z.string(),
  tools: z.array(
    z.object({
      name: z.string(),
      tier: z.enum(TOOL_TIERS).optional(),
    }),
  ),
});

export type Manifest = z.infer<typeof ManifestSchema>;
