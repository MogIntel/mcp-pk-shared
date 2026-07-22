/**
 * Red-phase UNIT spec — Story 1.2 `health` module (AC11, AD-17).
 *
 * Test ID:
 *   1.2-UNIT-012  health.report(status, meta) emits the canonical health event.  [P1]
 *
 * The module ships BOTH surfaces the epic AC and AD-17 each name (see story Open Question 5):
 *   - report(status, meta) — canonical health-event emitter (Nokar MCP Health Pills).
 *   - ping()               — the AD-17 base handler shape each MCP composes with its upstream check.
 *
 * Red signal today: ./health does not exist → collection failure.
 * globals:false → import the test API from 'vitest' explicitly.
 */
import { describe, it, expect } from 'vitest';
import { report, ping } from './health';

describe('Story 1.2 — health module (AC11)', () => {
  it('1.2-UNIT-012: report(status, meta) emits the canonical health event', () => {
    const evt = report('ok', { upstream: 'jazzcash' });
    expect(evt.status).toBe('ok');
    expect(evt.meta).toEqual({ upstream: 'jazzcash' });
    expect(['ok', 'degraded', 'down']).toContain(evt.status);
  });

  it('ping() returns the AD-17 base handler shape (each MCP composes its upstream check on top)', () => {
    const p = ping();
    expect(p.ok).toBe(true);
    expect(p.data).toEqual(
      expect.objectContaining({
        upstream_ok: expect.any(Boolean),
        checked_at: expect.any(String),
        latency_ms: expect.any(Number),
      }),
    );
    // checked_at is ISO-8601
    expect(() => new Date(p.data.checked_at).toISOString()).not.toThrow();
    expect(new Date(p.data.checked_at).toString()).not.toBe('Invalid Date');
  });
});
