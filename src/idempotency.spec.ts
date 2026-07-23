/**
 * Red-phase UNIT spec — Story 1.2 `idempotency` module (AC10, AD-11).
 *
 * Test ID:
 *   1.2-UNIT-011  idempotencyKey(entity, operation, ...parts) is stable for identical inputs
 *                 and changes for ANY drift in ANY part.
 *
 * Red signal today: ./idempotency does not exist → collection failure.
 * globals:false → import the test API from 'vitest' explicitly.
 */
import { describe, it, expect } from 'vitest';
import { idempotencyKey } from './idempotency';

describe('Story 1.2 — idempotency key derivation (AC10)', () => {
  it('1.2-UNIT-011: idempotencyKey is deterministic for identical inputs and drift-sensitive', () => {
    const a = idempotencyKey('order', 'create', 'ORD-1', { amount: 500 });
    const b = idempotencyKey('order', 'create', 'ORD-1', { amount: 500 });
    expect(a).toBe(b); // stable

    // any drift in any positional part yields a different key
    expect(idempotencyKey('order', 'create', 'ORD-2', { amount: 500 })).not.toBe(a); // entity part drift
    expect(idempotencyKey('order', 'refund', 'ORD-1', { amount: 500 })).not.toBe(a); // operation drift
    expect(idempotencyKey('payment', 'create', 'ORD-1', { amount: 500 })).not.toBe(a); // entity drift
    expect(idempotencyKey('order', 'create', 'ORD-1', { amount: 501 })).not.toBe(a); // param drift

    // key is a stable, non-empty string
    expect(typeof a).toBe('string');
    expect(a.length).toBeGreaterThan(0);
  });
});
