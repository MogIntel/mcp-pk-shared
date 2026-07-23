/**
 * Red-phase UNIT spec — Story 1.2 Approval-Token issuer/verifier (AC4, AC5, AC6, AC9).
 *
 * Test IDs:
 *   1.2-UNIT-003  issue → { token, token_id, issued_at, expires_at, params_hash, scope }; expires_at-issued_at===600.
 *   1.2-UNIT-004  params_hash === sha256Hex(canonicalJsonStringify(params)) over the full param set.
 *   1.2-UNIT-005  any signature-byte flip → TOKEN_SIGNATURE_INVALID (property, ≥100 seeded mutations).
 *   1.2-UNIT-006  now > expires_at + 30s → TOKEN_EXPIRED; within ±30s skew → still valid.
 *   1.2-UNIT-007  scope downgrade → TOKEN_SCOPE_MISMATCH.
 *   1.2-UNIT-008  any params-byte drift vs params_hash → TOKEN_PARAMS_MISMATCH (property, ≥100 seeded mutations).
 *   1.2-UNIT-014  accepts {clock, randomSource} for determinism AND signs the full 8-field AD-4 payload.
 *
 * Contract pinned by these specs (ATDD — dev-story keeps them green):
 *   - clock() returns epoch MILLISECONDS (prod default () => Date.now()); issued_at/expires_at are epoch SECONDS.
 *   - The SIGNED payload covers all EIGHT AD-4 fields: token_id, install_id, tool_name, params_hash,
 *     issued_at, expires_at, single_use_nonce, caller_identity — recovered on verify().payload.
 *   - verify() is TOTAL (never throws); malformed/tampered token → { valid:false, reason:'TOKEN_SIGNATURE_INVALID' }.
 *   - verify() check order short-circuits: signature → expiry → scope → params.
 *   - Signature compare is constant-time (crypto.timingSafeEqual) — documented; not directly assertable here.
 *
 * Red signal today: ./tokens does not exist → collection failure.
 * globals:false → import the test API from 'vitest' explicitly.
 */
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  issueApprovalToken,
  verifyApprovalToken,
  canonicalJsonStringify,
  sha256Hex,
  TTL_CONFIG,
  type IssueInput,
  type IssueOpts,
} from './tokens';

const SECRET = 'test-hmac-secret-please-inject';
const FIXED_MS = 1_770_000_000_000; // fixed epoch ms → deterministic issued_at/expires_at
const NONCE = Buffer.from('0123456789abcdef0123456789abcdef', 'hex');

const fixedOpts: IssueOpts = {
  clock: () => FIXED_MS,
  randomSource: () => NONCE,
};

function baseInput(overrides: Partial<IssueInput> = {}): IssueInput {
  return {
    scope: {
      install_id: 'inst_ABC',
      tool_name: 'mcp-jazzcash.create_payment_link',
      caller_identity: 'agent:runtime',
      conversation_id: 'conv_1',
      customer_phone: '+923001234567',
    },
    params: { amount: 500, currency: 'PKR', order_ref: 'ORD-1' },
    secret: SECRET,
    ttlSeconds: TTL_CONFIG,
    ...overrides,
  };
}

const goodScope = baseInput().scope;
const goodParams = baseInput().params;

function flipChar(s: string, idx: number): string {
  const flipped = String.fromCharCode(s.charCodeAt(idx) ^ 0x01);
  return s.slice(0, idx) + flipped + s.slice(idx + 1);
}

describe('Story 1.2 — Approval Token issue/verify', () => {
  it('1.2-UNIT-003: issue returns the convenience object with a canonical 600s TTL window', () => {
    const r = issueApprovalToken(baseInput(), fixedOpts);
    expect(r).toEqual(
      expect.objectContaining({
        token: expect.any(String),
        token_id: expect.any(String),
        issued_at: expect.any(Number),
        expires_at: expect.any(Number),
        params_hash: expect.any(String),
      }),
    );
    expect(r.scope.install_id).toBe('inst_ABC');
    // issued_at/expires_at are SECONDS; clock() is ms → floor(ms/1000).
    expect(r.issued_at).toBe(Math.floor(FIXED_MS / 1000));
    expect(r.expires_at - r.issued_at).toBe(TTL_CONFIG); // === 600
  });

  it('1.2-UNIT-004: params_hash === sha256Hex(canonicalJsonStringify(params)) over the full param set', () => {
    const input = baseInput();
    const r = issueApprovalToken(input, fixedOpts);
    expect(r.params_hash).toBe(sha256Hex(canonicalJsonStringify(input.params)));
  });

  it('1.2-UNIT-014: accepts {clock, randomSource} for determinism and signs the full 8-field AD-4 payload', () => {
    const a = issueApprovalToken(baseInput(), fixedOpts);
    const b = issueApprovalToken(baseInput(), fixedOpts);
    expect(a.token).toBe(b.token); // fully deterministic under injected clock + randomSource

    const v = verifyApprovalToken(a.token, SECRET, {
      clock: () => FIXED_MS,
      expectedScope: goodScope,
      params: goodParams,
    });
    expect(v.valid).toBe(true);
    if (v.valid) {
      // all EIGHT AD-4 fields must be present in the signed/recovered payload (guards the
      // "silently drops single_use_nonce/tool_name/caller_identity" defeat).
      expect(Object.keys(v.payload).sort()).toEqual([
        'caller_identity',
        'expires_at',
        'install_id',
        'issued_at',
        'params_hash',
        'single_use_nonce',
        'token_id',
        'tool_name',
      ]);
      expect(v.payload.single_use_nonce).toBe(NONCE.toString('hex'));
      expect(v.payload.tool_name).toBe('mcp-jazzcash.create_payment_link');
      expect(v.payload.caller_identity).toBe('agent:runtime');
      expect(v.payload.install_id).toBe('inst_ABC');
    }
  });

  it('1.2-UNIT-006: TOKEN_EXPIRED past expires_at + 30s; still valid within the ±30s skew band', () => {
    const r = issueApprovalToken(baseInput(), fixedOpts);
    const expiresMs = r.expires_at * 1000;

    const withinSkew = verifyApprovalToken(r.token, SECRET, {
      clock: () => expiresMs + 29_000, // +29s < 30s skew
      expectedScope: goodScope,
      params: goodParams,
    });
    expect(withinSkew.valid).toBe(true);

    const pastSkew = verifyApprovalToken(r.token, SECRET, {
      clock: () => expiresMs + 31_000, // +31s > 30s skew
      expectedScope: goodScope,
      params: goodParams,
    });
    expect(pastSkew).toEqual({ valid: false, reason: 'TOKEN_EXPIRED' });
  });

  it('1.2-UNIT-007: scope downgrade (install_id drift) → TOKEN_SCOPE_MISMATCH', () => {
    const r = issueApprovalToken(baseInput(), fixedOpts);
    const downgraded = verifyApprovalToken(r.token, SECRET, {
      clock: () => FIXED_MS,
      expectedScope: { ...goodScope, install_id: 'inst_OTHER' }, // drift vs signed scope
      params: goodParams,
    });
    expect(downgraded).toEqual({ valid: false, reason: 'TOKEN_SCOPE_MISMATCH' });
  });

  it('1.2-UNIT-005: any signature-byte flip → TOKEN_SIGNATURE_INVALID (property, 128 seeded runs)', () => {
    const r = issueApprovalToken(baseInput(), fixedOpts);
    fc.assert(
      fc.property(fc.integer({ min: 0, max: r.token.length - 1 }), (idx) => {
        const flipped = flipChar(r.token, idx);
        const v = verifyApprovalToken(flipped, SECRET, {
          clock: () => FIXED_MS,
          expectedScope: goodScope,
          params: goodParams,
        });
        return v.valid === false && v.reason === 'TOKEN_SIGNATURE_INVALID';
      }),
      { seed: 20260722, numRuns: 128 }, // fixed seed — no wall-clock randomness (T-C3)
    );
  });

  it('1.2-UNIT-008: any params-byte drift vs params_hash → TOKEN_PARAMS_MISMATCH (property, 128 seeded runs)', () => {
    const r = issueApprovalToken(baseInput(), fixedOpts);
    fc.assert(
      fc.property(
        fc.dictionary(fc.string({ minLength: 1 }), fc.oneof(fc.integer(), fc.string(), fc.boolean())),
        (driftedParams) => {
          // only meaningful when the params actually differ from the signed set
          fc.pre(canonicalJsonStringify(driftedParams) !== canonicalJsonStringify(goodParams));
          const v = verifyApprovalToken(r.token, SECRET, {
            clock: () => FIXED_MS,
            expectedScope: goodScope,
            params: driftedParams,
          });
          return v.valid === false && v.reason === 'TOKEN_PARAMS_MISMATCH';
        },
      ),
      { seed: 20260723, numRuns: 128 },
    );
  });
});
