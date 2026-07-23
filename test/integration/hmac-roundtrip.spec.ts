/**
 * Red-phase INTEGRATION spec — Story 1.2 HMAC round-trip (AC13, 1.2-INT-001).
 *
 * Test ID:
 *   1.2-INT-001  issue → verify against the REAL secret round-trips valid, using PROD crypto defaults
 *                (no injected clock/randomSource). Exercises node:crypto HMAC end-to-end.
 *
 * Unlike the unit specs, this deliberately uses the real defaults (clock = Date.now,
 * randomSource = crypto.randomBytes) so the true crypto path is what's covered.
 *
 * Red signal today: ../../src/tokens does not exist → collection failure.
 * globals:false → import the test API from 'vitest' explicitly.
 */
import { describe, it, expect } from 'vitest';
import { randomBytes } from 'node:crypto';
import { issueApprovalToken, verifyApprovalToken } from '../../src/tokens';

describe('Story 1.2 — HMAC round-trip integration (1.2-INT-001)', () => {
  it('1.2-INT-001: issue → verify against the real secret round-trips valid (prod crypto defaults)', () => {
    const secret = randomBytes(32).toString('hex'); // real secret, real randomness
    const scope = {
      install_id: 'inst_INT',
      tool_name: 'mcp-easypaisa.create_payment_link',
      caller_identity: 'agent:runtime',
    };
    const params = { amount: 1200, currency: 'PKR', order_ref: 'ORD-INT-1' };

    // no opts bag → prod defaults kick in: clock = Date.now, randomSource = crypto.randomBytes
    const issued = issueApprovalToken({ scope, params, secret });
    const verified = verifyApprovalToken(issued.token, secret, { expectedScope: scope, params });

    expect(verified.valid).toBe(true);
    if (verified.valid) {
      expect(verified.payload.install_id).toBe('inst_INT');
      expect(verified.payload.tool_name).toBe('mcp-easypaisa.create_payment_link');
      expect(verified.payload.params_hash).toBe(issued.params_hash);
    }

    // a wrong secret must NOT verify (real HMAC, real rejection)
    const wrong = verifyApprovalToken(issued.token, `${secret}00`, { expectedScope: scope, params });
    expect(wrong.valid).toBe(false);
  });
});
