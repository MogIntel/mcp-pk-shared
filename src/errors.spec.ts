/**
 * Red-phase UNIT spec — Story 1.2 `errors` module (AC12, AD-10).
 *
 * Test ID:
 *   1.2-UNIT-013  errors exports each canonical taxonomy member carrying { code, retryable, httpStatus },
 *                 matching the story's recommended AD-10 table; errors serialize to the snake_case
 *                 wire union (errors-as-DATA, never thrown across the MCP boundary).
 *
 * Contract pinned (ATDD): each taxonomy member is exported by its code name and, whether a class
 * or a factory, yields an object exposing:
 *   - code: string        (=== the export name)
 *   - retryable: boolean
 *   - httpStatus: number  (camelCase in the convenience object)
 *   - toWire(): { ok:false, error:{ code, message, retryable, http_status } }  (snake_case ON THE WIRE)
 *
 * Red signal today: ./errors does not exist → collection failure.
 * globals:false → import the test API from 'vitest' explicitly.
 */
import { describe, it, expect } from 'vitest';
import * as errors from './errors';

/** Story Dev-Notes recommended AD-10 table (AC12). */
const EXPECTED: Record<string, { retryable: boolean; httpStatus: number }> = {
  AMOUNT_EXCEEDS_TIER: { retryable: false, httpStatus: 422 },
  AMOUNT_BELOW_TIER: { retryable: false, httpStatus: 422 },
  TOKEN_EXPIRED: { retryable: false, httpStatus: 401 },
  TOKEN_SCOPE_MISMATCH: { retryable: false, httpStatus: 403 },
  TOKEN_PARAMS_MISMATCH: { retryable: false, httpStatus: 403 },
  RATE_LIMITED: { retryable: true, httpStatus: 429 },
  UPSTREAM_ERROR: { retryable: true, httpStatus: 502 },
  IDEMPOTENCY_CONFLICT: { retryable: false, httpStatus: 409 },
};

/** Accept either a new-able class or a factory function returning the error object. */
function makeError(member: unknown): Record<string, unknown> {
  if (typeof member === 'function') {
    try {
      return new (member as new (msg?: string) => Record<string, unknown>)('msg');
    } catch {
      return (member as (msg?: string) => Record<string, unknown>)('msg');
    }
  }
  return member as Record<string, unknown>;
}

describe('Story 1.2 — errors taxonomy (AC12, AD-10)', () => {
  it('1.2-UNIT-013: every canonical error exposes { code, retryable, httpStatus } per the AD-10 table', () => {
    for (const [name, expected] of Object.entries(EXPECTED)) {
      const member = (errors as Record<string, unknown>)[name];
      expect(member, `errors.${name} must be exported`).toBeDefined();
      const instance = makeError(member);
      expect(instance.code).toBe(name);
      expect(instance.retryable).toBe(expected.retryable);
      expect(instance.httpStatus).toBe(expected.httpStatus);
    }
  });

  it('errors serialize to the snake_case AD-10 wire union (errors-as-data, never thrown across the boundary)', () => {
    const wire = (makeError((errors as Record<string, unknown>).UPSTREAM_ERROR) as {
      toWire: () => { ok: boolean; error: Record<string, unknown> };
    }).toWire();
    expect(wire.ok).toBe(false);
    expect(wire.error).toEqual(
      expect.objectContaining({
        code: 'UPSTREAM_ERROR',
        retryable: true,
        http_status: 502, // snake_case on the wire — NOT httpStatus
        message: expect.any(String),
      }),
    );
  });
});
