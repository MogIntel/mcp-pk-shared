// @mogintel/mcp-pk-shared — `tokens` module (Story 1.2, AC4–AC9 / AD-4).
//
// The single library both the signer and every verifier import:
//   - `canonicalJsonStringify` — the ONE byte-stable JSON serializer (AC7). It lives ONLY here.
//   - `issueApprovalToken` / `verifyApprovalToken` — HMAC-SHA256 Approval Tokens over the full
//     8-field AD-4 payload (AC4, AC5).
//   - `TTL_CONFIG` / `CLOCK_SKEW_SECONDS` — the canonical, single-source-of-truth constants (AC9).
//
// Determinism discipline (AC6, T-C3): all time + randomness flow through an injectable opts bag;
// prod defaults are `() => Date.now()` and `crypto.randomBytes`. No un-injected `Date.now()` or
// `crypto.randomBytes()` at any call site here — the Story 1.13 adversarial suite and the Story 1.8
// test-mode signer depend on these injection points existing.

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// ─────────────────────────────────────────────────────────────────────────────
// Canonical constants (AC9). SINGLE SOURCE OF TRUTH — no consumer may define a local TTL const.
//
// ENFORCEMENT TARGET — Story 1.11 wires the ESLint rule "no local TTL const anywhere in the
// workspace"; this story's obligation is to publish the constant + document the rule so 1.11 can
// enforce it. ESLint is not installed yet (`npm run lint` is an echo stub).
// ─────────────────────────────────────────────────────────────────────────────

/** Canonical Approval-Token TTL, in seconds (R-SEC-003, BLOCK; Spine Open Item 5: 5→10min). */
export const TTL_CONFIG = 600;

/** Canonical allowed clock skew on verify, in seconds. */
export const CLOCK_SKEW_SECONDS = 30;

/** Version of the byte-sensitive canonical-JSON golden corpus (AC8, T-C6). Consumers assert this at boot. */
export const CANONICAL_JSON_CORPUS_VERSION = '1.0.0';

// ─────────────────────────────────────────────────────────────────────────────
// Canonical JSON (AC7) — the single byte-stable serializer.
// Sorted keys (recursively, by UTF-16 code unit), no insignificant whitespace, JSON-spec escapes.
// Float policy: non-finite numbers (NaN, ±Infinity) are rejected; finite numbers use JS's canonical
// shortest round-trip formatting (`JSON.stringify` of a number). `undefined`-valued keys are omitted
// (JSON semantics); a top-level `undefined` serializes to `null` for a total function.
// ─────────────────────────────────────────────────────────────────────────────

export function canonicalJsonStringify(value: unknown): string {
  return serialize(value);
}

function serialize(value: unknown): string {
  if (value === null || value === undefined) return 'null';

  const t = typeof value;

  if (t === 'number') {
    if (!Number.isFinite(value as number)) {
      throw new Error('canonicalJsonStringify: non-finite numbers are not permitted');
    }
    return JSON.stringify(value);
  }

  if (t === 'boolean') return (value as boolean) ? 'true' : 'false';

  if (t === 'string') return JSON.stringify(value);

  if (t === 'bigint') {
    throw new Error('canonicalJsonStringify: bigint is not serializable');
  }

  if (Array.isArray(value)) {
    // Index loop (not `.map`) so sparse-array HOLES are normalized to `null` too — `.map` skips
    // holes, which would emit invalid JSON like `[1,,3]`. Matches `JSON.stringify` → `[1,null,3]`.
    const items: string[] = [];
    for (let i = 0; i < value.length; i++) {
      items.push(serialize(value[i] === undefined ? null : value[i]));
    }
    return '[' + items.join(',') + ']';
  }

  if (t === 'object') {
    // Fail closed on non-plain objects (Date, Map, Set, RegExp, class instances, anything with a
    // `toJSON`): they have no own enumerable keys, so the key-walk below would collapse them to `{}`
    // — silently colliding distinct values (a params-binding + idempotency-drift hazard) and
    // diverging from `JSON.stringify`. Only plain objects (prototype `Object.prototype` or `null`)
    // are canonicalizable; everything else throws, matching the bigint / non-finite policy above.
    const proto = Object.getPrototypeOf(value);
    if (proto !== null && proto !== Object.prototype) {
      const name = (value as { constructor?: { name?: string } }).constructor?.name ?? 'unknown';
      throw new Error(`canonicalJsonStringify: non-plain object (${name}) is not serializable`);
    }
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    const parts: string[] = [];
    for (const key of keys) {
      const v = obj[key];
      if (v === undefined || typeof v === 'function' || typeof v === 'symbol') continue;
      parts.push(JSON.stringify(key) + ':' + serialize(v));
    }
    return '{' + parts.join(',') + '}';
  }

  // functions / symbols at the top level have no JSON representation.
  throw new Error(`canonicalJsonStringify: unsupported value of type ${t}`);
}

/** SHA-256 hex digest of a string or buffer (thin `node:crypto` wrapper). */
export function sha256Hex(input: string | Buffer): string {
  return createHash('sha256').update(input).digest('hex');
}

// ─────────────────────────────────────────────────────────────────────────────
// Approval Tokens (AC4–AC6, AD-4).
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Issue-time scope. Carries the AD-8 envelope fields PLUS the two token-bound payload fields
 * (`tool_name`, `caller_identity`) sourced from the issue context. `conversation_id` /
 * `customer_phone` are optional (a scope may exist pre-conversation).
 */
export interface IssueScope {
  install_id: string;
  tool_name: string;
  caller_identity: string;
  conversation_id?: string;
  customer_phone?: string;
}

export interface IssueInput {
  scope: IssueScope;
  params: unknown;
  secret: string;
  /** Defaults to `TTL_CONFIG` (600s) — the single canonical TTL. */
  ttlSeconds?: number;
}

export interface IssueOpts {
  /** Returns epoch MILLISECONDS. Prod default `() => Date.now()`. */
  clock?: () => number;
  /** Returns `n` random bytes. Prod default `crypto.randomBytes`. */
  randomSource?: (n: number) => Buffer;
}

/** The full 8-field AD-4 payload covered by the HMAC signature. */
export interface ApprovalTokenPayload {
  token_id: string;
  install_id: string;
  tool_name: string;
  params_hash: string;
  /** Epoch SECONDS. */
  issued_at: number;
  /** Epoch SECONDS. */
  expires_at: number;
  single_use_nonce: string;
  caller_identity: string;
}

/** Convenience object returned by `issueApprovalToken` (test-design `1.2-UNIT-003`). */
export interface IssuedApprovalToken {
  token: string;
  token_id: string;
  issued_at: number;
  expires_at: number;
  params_hash: string;
  scope: IssueScope;
}

export type VerifyFailureReason =
  | 'TOKEN_SIGNATURE_INVALID'
  | 'TOKEN_EXPIRED'
  | 'TOKEN_SCOPE_MISMATCH'
  | 'TOKEN_PARAMS_MISMATCH';

export type VerifyResult =
  | { valid: true; payload: ApprovalTokenPayload }
  | { valid: false; reason: VerifyFailureReason };

export interface VerifyOpts {
  /** Returns epoch MILLISECONDS. Prod default `() => Date.now()`. */
  clock?: () => number;
  /**
   * Expected scope to bind against; `install_id` / `tool_name` / `caller_identity` are compared when
   * present. Accepts a full `IssueScope` (extra fields like `conversation_id` are ignored).
   */
  expectedScope?: Partial<Pick<IssueScope, 'install_id' | 'tool_name' | 'caller_identity'>>;
  /** The parameter set the caller claims; re-hashed and compared to the signed `params_hash`. */
  params?: unknown;
}

const PROD_CLOCK = (): number => Date.now();
const PROD_RANDOM = (n: number): Buffer => randomBytes(n);

function b64url(input: string | Buffer): string {
  return Buffer.from(input as never).toString('base64url');
}

function hmac(secret: string, message: string): Buffer {
  return createHmac('sha256', secret).update(message).digest();
}

/**
 * Issue an Approval Token. The signed bytes cover ALL EIGHT AD-4 fields (including
 * `single_use_nonce`, `tool_name`, `caller_identity`) so downstream single-use enforcement and
 * scope/params binding work; the returned convenience object is a reduced view. The HMAC signs the
 * base64url-encoded payload string, so ANY byte flip anywhere in the token invalidates the signature.
 */
export function issueApprovalToken(input: IssueInput, opts: IssueOpts = {}): IssuedApprovalToken {
  if (typeof input.secret !== 'string' || input.secret.length === 0) {
    throw new Error('issueApprovalToken: secret must be a non-empty string');
  }
  const clock = opts.clock ?? PROD_CLOCK;
  const randomSource = opts.randomSource ?? PROD_RANDOM;
  const ttlSeconds = input.ttlSeconds ?? TTL_CONFIG;
  if (!Number.isInteger(ttlSeconds) || ttlSeconds <= 0) {
    throw new Error('issueApprovalToken: ttlSeconds must be a positive integer number of seconds');
  }

  const issued_at = Math.floor(clock() / 1000);
  const expires_at = issued_at + ttlSeconds;

  const single_use_nonce = randomSource(16).toString('hex');
  const params_hash = sha256Hex(canonicalJsonStringify(input.params));
  const token_id =
    'atk_' +
    sha256Hex(
      canonicalJsonStringify({
        install_id: input.scope.install_id,
        tool_name: input.scope.tool_name,
        issued_at,
        single_use_nonce,
      }),
    ).slice(0, 24);

  const payload: ApprovalTokenPayload = {
    token_id,
    install_id: input.scope.install_id,
    tool_name: input.scope.tool_name,
    params_hash,
    issued_at,
    expires_at,
    single_use_nonce,
    caller_identity: input.scope.caller_identity,
  };

  const payloadB64 = b64url(canonicalJsonStringify(payload));
  const sigB64 = b64url(hmac(input.secret, payloadB64));
  const token = `${payloadB64}.${sigB64}`;

  return { token, token_id, issued_at, expires_at, params_hash, scope: input.scope };
}

/**
 * Verify an Approval Token. TOTAL — never throws. Returns a discriminated result. Check order
 * short-circuits: signature → expiry → scope → params. Signature comparison is constant-time
 * (`crypto.timingSafeEqual`). Single-use / replay (`TOKEN_REPLAY`) is NOT enforced here — it is a
 * Postgres `INSERT … ON CONFLICT` concern owned by the consumer.
 */
export function verifyApprovalToken(token: string, secret: string, opts: VerifyOpts = {}): VerifyResult {
  const clock = opts.clock ?? PROD_CLOCK;

  // ── signature ──────────────────────────────────────────────────────────────
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false, reason: 'TOKEN_SIGNATURE_INVALID' };
  const [payloadB64, sigB64] = parts;

  const expectedSig = hmac(secret, payloadB64);
  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(sigB64, 'base64url');
  } catch {
    return { valid: false, reason: 'TOKEN_SIGNATURE_INVALID' };
  }
  if (providedSig.length !== expectedSig.length || !timingSafeEqual(providedSig, expectedSig)) {
    return { valid: false, reason: 'TOKEN_SIGNATURE_INVALID' };
  }

  let payload: ApprovalTokenPayload;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as ApprovalTokenPayload;
  } catch {
    return { valid: false, reason: 'TOKEN_SIGNATURE_INVALID' };
  }

  // ── expiry (±CLOCK_SKEW_SECONDS validity band — both bounds enforced) ────────
  const nowSec = Math.floor(clock() / 1000);
  if (!Number.isFinite(payload.issued_at) || !Number.isFinite(payload.expires_at)) {
    // Signature passed but the signed payload carries a malformed time field (a buggy/hostile
    // co-issuer sharing the secret) — fail closed instead of letting a NaN comparison read as valid.
    return { valid: false, reason: 'TOKEN_EXPIRED' };
  }
  if (nowSec > payload.expires_at + CLOCK_SKEW_SECONDS) {
    return { valid: false, reason: 'TOKEN_EXPIRED' };
  }
  if (nowSec < payload.issued_at - CLOCK_SKEW_SECONDS) {
    // Future-dated / not-yet-valid token (issuer clock ahead) — below the lower skew bound.
    return { valid: false, reason: 'TOKEN_EXPIRED' };
  }

  // ── scope ────────────────────────────────────────────────────────────────────
  const expected = opts.expectedScope;
  if (expected) {
    const scopeFields: (keyof ApprovalTokenPayload)[] = ['install_id', 'tool_name', 'caller_identity'];
    for (const field of scopeFields) {
      const want = (expected as Record<string, unknown>)[field];
      if (want !== undefined && want !== payload[field]) {
        return { valid: false, reason: 'TOKEN_SCOPE_MISMATCH' };
      }
    }
  }

  // ── params ────────────────────────────────────────────────────────────────────
  if (opts.params !== undefined) {
    let paramsHash: string;
    try {
      paramsHash = sha256Hex(canonicalJsonStringify(opts.params));
    } catch {
      // Keep verify TOTAL (never throws): `canonicalJsonStringify` rejects un-hashable params
      // (bigint, non-finite, non-plain objects, cyclic). Such params cannot match the signed
      // `params_hash`, so surface a mismatch as data rather than throwing across the boundary.
      return { valid: false, reason: 'TOKEN_PARAMS_MISMATCH' };
    }
    if (paramsHash !== payload.params_hash) {
      return { valid: false, reason: 'TOKEN_PARAMS_MISMATCH' };
    }
  }

  return { valid: true, payload };
}
