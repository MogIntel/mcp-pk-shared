// @mogintel/mcp-pk-shared — `health` module (Story 1.2, AC11 / AD-17).
//
// Ships BOTH surfaces the epic AC (`report`) and AD-17 (`ping`) each name (story Open Question 5):
//   - `ping()`   — the AD-17 base handler shape each MCP COMPOSES with its provider-specific upstream
//                  check. The 30s result-cache + the live upstream call live in each MCP's composition,
//                  NOT here (the base handler reports no upstream to probe → `upstream_ok: true`).
//   - `report()` — the canonical health-event emitter consumable by Nokar's MCP Health Pills.
// Both share one canonical status vocabulary.

/** Canonical health status vocabulary shared by `ping` and `report`. */
export type HealthStatus = 'ok' | 'degraded' | 'down';

/** Canonical health event emitted for the dashboard (MCP Health Pills). */
export interface HealthEvent {
  status: HealthStatus;
  meta: Record<string, unknown>;
}

/** The AD-17 base `ping()` result shape. Registered `T1_READ` by each composing MCP. */
export interface PingResult {
  ok: true;
  data: {
    upstream_ok: boolean;
    /** ISO-8601 timestamp. */
    checked_at: string;
    latency_ms: number;
  };
}

/** Emit the canonical health event. Pure — no I/O, no upstream calls. */
export function report(status: HealthStatus, meta: Record<string, unknown> = {}): HealthEvent {
  return { status, meta };
}

/**
 * Base health handler shape (AD-17). No live upstream call — each MCP composes its provider-specific
 * upstream check (and the 30s result-cache) on top of this base. Reports `upstream_ok: true` because
 * the base handler has nothing to probe. Time flows through an injectable `clock` (prod default
 * `() => Date.now()`) per the AC6 determinism discipline — no un-injected `Date.now()` at this call site.
 */
export function ping(clock: () => number = () => Date.now()): PingResult {
  const start = clock();
  const checked_at = new Date(start).toISOString();
  const latency_ms = Math.max(0, clock() - start);
  return { ok: true, data: { upstream_ok: true, checked_at, latency_ms } };
}
