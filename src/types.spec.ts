/**
 * Red-phase UNIT spec — Story 1.2 `types` module (AC3).
 *
 * Test IDs:
 *   1.2-UNIT-001  TIER_REGISTRY exports the tool-tier enum (T1/T2/T3 ONLY — no T0) + a tool→tier map.
 *   1.2-UNIT-002  types exports ScopeEnvelope, AuditLogRow, CorrelationContext (structural) + ManifestSchema (Zod).
 *
 * Red signal today: ./types does not exist → the value imports (TIER_REGISTRY, ManifestSchema)
 * fail at collection ("Cannot find module './types'"). The `satisfies` clauses additionally make
 * `npm run typecheck` (tsc --noEmit over src/**) fail red if any exported TYPE is missing/wrong.
 *
 * ⚠️ T0 is a WhatsApp messaging-capacity tier (AD-27) — a DIFFERENT axis. Tool tiers are T1/T2/T3.
 * globals:false → import the test API from 'vitest' explicitly.
 */
import { describe, it, expect, expectTypeOf } from 'vitest';
import {
  TIER_REGISTRY,
  ManifestSchema,
  type ToolTier,
  type ScopeEnvelope,
  type AuditLogRow,
  type CorrelationContext,
} from './types';

describe('Story 1.2 — types module (AC3)', () => {
  it('1.2-UNIT-001: TIER_REGISTRY exports the tool-tier enum (T1/T2/T3 only) + an (empty) tool→tier map', () => {
    expect(TIER_REGISTRY.TIERS).toEqual(['T1_READ', 'T2_WRITE_CONFIRM', 'T3_HUMAN_ONLY']);
    // T0 must NOT appear — it is a messaging-capacity tier (AD-27), not a tool tier.
    expect(TIER_REGISTRY.TIERS as readonly string[]).not.toContain('T0');
    // Trust root ships the TYPE of the map, empty — providers populate their own per repo (AD-3).
    expect(typeof TIER_REGISTRY.toolTierMap).toBe('object');
    expect(Object.keys(TIER_REGISTRY.toolTierMap)).toHaveLength(0);
  });

  it('1.2-UNIT-002: ManifestSchema (Zod) validates a manifest; type exports are structurally present', () => {
    // ManifestSchema is a runtime Zod value.
    const ok = ManifestSchema.safeParse({
      name: '@mogintel/mcp-jazzcash',
      version: '1.0.0',
      spec_version: '1',
      tools: [],
    });
    expect(ok.success).toBe(true);
    const bad = ManifestSchema.safeParse({ name: 123 });
    expect(bad.success).toBe(false);

    // Structural presence of the exported types — compile-time red (tsc) if a type is absent/wrong.
    const scope = { install_id: 'inst_1' } satisfies ScopeEnvelope; // AD-8
    const corr = { install_id: 'inst_1', request_id: 'uuidv7-here' } satisfies CorrelationContext; // AD-23
    const row = {
      id: 'row_1',
      prev_hash: '',
      hash: 'h1',
      domain: 'payments',
      actor_type: 'agent',
      actor_id: 'agent:runtime',
      action: 'create',
      subject_type: 'order',
      subject_id: 'ORD-1',
      params_hash: 'ph',
      outcome: 'ok',
      occurred_at: '2026-07-22T00:00:00.000Z',
    } satisfies AuditLogRow; // Story 1.3 audit_chain shape (type only)

    expect(scope.install_id).toBe('inst_1');
    expect(corr.request_id).toBe('uuidv7-here');
    expect(row.domain).toBe('payments');
    expectTypeOf<ToolTier>().toEqualTypeOf<'T1_READ' | 'T2_WRITE_CONFIRM' | 'T3_HUMAN_ONLY'>();
  });
});
