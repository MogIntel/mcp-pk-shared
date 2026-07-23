// Quick-start for @mogintel/mcp-pk-shared — Story 1.2 trust root.
// Issue an Approval Token over the full AD-4 payload and verify it against the same secret.
import {
  issueApprovalToken,
  verifyApprovalToken,
  idempotencyKey,
  TTL_CONFIG,
} from '@mogintel/mcp-pk-shared';

const secret = process.env.HMAC_SECRET ?? 'dev-only-secret';

const scope = {
  install_id: 'inst_demo',
  tool_name: 'mcp-jazzcash.create_payment_link',
  caller_identity: 'agent:runtime',
};
const params = { amount: 500, currency: 'PKR', order_ref: 'ORD-1' };

// ttlSeconds defaults to the canonical TTL_CONFIG (600s) — never define a local TTL const.
const issued = issueApprovalToken({ scope, params, secret, ttlSeconds: TTL_CONFIG });

const result = verifyApprovalToken(issued.token, secret, { expectedScope: scope, params });
if (result.valid) {
  // result.payload carries all eight AD-4 fields, including single_use_nonce.
  console.log('verified', result.payload.token_id);
} else {
  console.error('rejected:', result.reason); // discriminated failure reason (errors-as-data)
}

// Idempotency keys derive from the same canonical-JSON serializer — stable, drift-sensitive.
console.log('idem', idempotencyKey('order', 'create', params.order_ref, params));
