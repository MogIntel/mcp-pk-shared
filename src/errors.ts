// @mogintel/mcp-pk-shared — `errors` module (Story 1.2, AC12 / AD-10).
//
// The canonical error taxonomy. ⚠️ Errors are DATA across the MCP boundary — NEVER thrown across it.
// Each member is a class carrying `{ code, retryable, httpStatus }` for convenience, and serialises
// via `toWire()` to the AD-10 snake_case wire union `{ ok:false, error:{ code, message, retryable,
// http_status, upstream_ref? } }` (`SPINE:154`). The convenience field is `httpStatus` (camel); the
// WIRE field is `http_status` (snake) — one source of truth, mapped in `toWire()`.
//
// Per-upstream timeout default is 8s (AD-10); retries happen only at the agent-runtime layer (MCPs
// are single-attempt). No retry/timeout logic lives in this module.

/** AD-10 wire union — errors-as-data. Success side is `{ ok:true, data:T }`; this is the error side. */
export interface WireError {
  ok: false;
  error: {
    code: string;
    message: string;
    retryable: boolean;
    http_status: number;
    upstream_ref?: string;
  };
}

/** Base class for every taxonomy member. Extends `Error` for stack ergonomics but is never thrown across the boundary. */
export class PakStackError extends Error {
  readonly code: string;
  readonly retryable: boolean;
  readonly httpStatus: number;
  upstream_ref?: string;

  constructor(
    code: string,
    retryable: boolean,
    httpStatus: number,
    message?: string,
    upstream_ref?: string,
  ) {
    super(message ?? code);
    this.name = code;
    this.code = code;
    this.retryable = retryable;
    this.httpStatus = httpStatus;
    this.upstream_ref = upstream_ref;
    // Restore prototype chain when transpiled to ES5-style targets.
    Object.setPrototypeOf(this, new.target.prototype);
  }

  /** Serialise to the AD-10 snake_case wire union. `httpStatus` (camel) → `http_status` (snake). */
  toWire(): WireError {
    const error: WireError['error'] = {
      code: this.code,
      message: this.message,
      retryable: this.retryable,
      http_status: this.httpStatus,
    };
    if (this.upstream_ref !== undefined) error.upstream_ref = this.upstream_ref;
    return { ok: false, error };
  }
}

/** Canonical code → { retryable, httpStatus } table (AC12, story Dev-Notes). Frozen single source of truth. */
export const ERROR_TABLE = Object.freeze({
  AMOUNT_EXCEEDS_TIER: { retryable: false, httpStatus: 422 },
  AMOUNT_BELOW_TIER: { retryable: false, httpStatus: 422 },
  TOKEN_EXPIRED: { retryable: false, httpStatus: 401 },
  TOKEN_SIGNATURE_INVALID: { retryable: false, httpStatus: 401 },
  TOKEN_SCOPE_MISMATCH: { retryable: false, httpStatus: 403 },
  TOKEN_PARAMS_MISMATCH: { retryable: false, httpStatus: 403 },
  RATE_LIMITED: { retryable: true, httpStatus: 429 },
  UPSTREAM_ERROR: { retryable: true, httpStatus: 502 },
  IDEMPOTENCY_CONFLICT: { retryable: false, httpStatus: 409 },
} as const);

export type ErrorCode = keyof typeof ERROR_TABLE;

/** Build a concrete `PakStackError` subclass bound to a code + its table entry. */
function defineError(code: ErrorCode): new (message?: string, upstream_ref?: string) => PakStackError {
  const { retryable, httpStatus } = ERROR_TABLE[code];
  return class extends PakStackError {
    constructor(message?: string, upstream_ref?: string) {
      super(code, retryable, httpStatus, message, upstream_ref);
    }
  };
}

export const AMOUNT_EXCEEDS_TIER = defineError('AMOUNT_EXCEEDS_TIER');
export const AMOUNT_BELOW_TIER = defineError('AMOUNT_BELOW_TIER');
export const TOKEN_EXPIRED = defineError('TOKEN_EXPIRED');
export const TOKEN_SIGNATURE_INVALID = defineError('TOKEN_SIGNATURE_INVALID');
export const TOKEN_SCOPE_MISMATCH = defineError('TOKEN_SCOPE_MISMATCH');
export const TOKEN_PARAMS_MISMATCH = defineError('TOKEN_PARAMS_MISMATCH');
export const RATE_LIMITED = defineError('RATE_LIMITED');
export const UPSTREAM_ERROR = defineError('UPSTREAM_ERROR');
export const IDEMPOTENCY_CONFLICT = defineError('IDEMPOTENCY_CONFLICT');

/** Runtime guard for the taxonomy base. */
export function isPakStackError(value: unknown): value is PakStackError {
  return value instanceof PakStackError;
}
