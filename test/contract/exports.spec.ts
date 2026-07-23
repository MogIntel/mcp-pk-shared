/**
 * Red-phase CONTRACT spec — Story 1.2 trust-root module boundary (AD-13).
 *
 * Test IDs:
 *   1.2-STATIC-001  Only the five sanctioned modules under src/ (+ index barrel).
 *   1.2-STATIC-002  No cross-imports to business/provider/UI/DB/network code or an @mogintel sibling.
 *   1.2-STATIC-003  tokens exports a non-empty CANONICAL_JSON_CORPUS_VERSION string.
 *   1.2-STATIC-004  tokens publishes the canonical TTL_CONFIG === 600 (+ CLOCK_SKEW_SECONDS === 30).
 *
 * Design: 001/002 are pure filesystem/import-graph scans (no runtime import), so they RUN
 * and fail on assertion. 003/004 use dynamic import() inside the test so a missing tokens.ts
 * fails THAT test (red) without breaking collection of 001/002.
 *
 * Red signal today: none of the five modules exist yet → 001 fails (missing modules),
 * 002 fails (files absent), 003/004 fail (dynamic import rejects). This is intended.
 *
 * globals:false → import the test API from 'vitest' explicitly.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { resolve, join } from 'node:path';

const SRC = resolve(__dirname, '../../src');

/** The only top-level source modules AD-13 permits (index.ts barrel is allowed separately). */
const SANCTIONED = ['errors', 'tokens', 'types', 'idempotency', 'health'] as const;
const ALLOWED_NON_MODULE_FILES = new Set(['index.ts']);

/** AD-13 forbidden import shapes — presence of any is a boundary violation. */
const FORBIDDEN_IMPORT_PATTERNS: { pattern: RegExp; label: string }[] = [
  { pattern: /@mogintel\//, label: '@mogintel/* sibling package' },
  { pattern: /\b(pg|postgres|drizzle|kysely|mysql2?|sqlite3?)\b/, label: 'DB driver' },
  { pattern: /\b(axios|node-fetch|undici|got|node:http|node:https)\b/, label: 'network client' },
  { pattern: /\b(react|vue|@angular|next)\b/, label: 'UI framework' },
  { pattern: /\.\.\/(facade|agent|dashboard|services|db)\b/, label: 'business/provider/UI relative import' },
];

function listSrcModuleFiles(): string[] {
  if (!existsSync(SRC)) return [];
  return readdirSync(SRC).filter(
    (f) => f.endsWith('.ts') && !f.endsWith('.spec.ts') && statSync(join(SRC, f)).isFile(),
  );
}

/** Extract every import/export/dynamic-import source specifier from a TS source string. */
function parseImportSources(src: string): string[] {
  const sources: string[] = [];
  const fromRe = /(?:import|export)[\s\S]*?from\s*['"]([^'"]+)['"]/g;
  const bareRe = /import\s+['"]([^'"]+)['"]/g;
  const dynRe = /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const re of [fromRe, bareRe, dynRe]) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(src)) !== null) sources.push(m[1]);
  }
  return sources;
}

describe('Story 1.2 — trust-root module boundary (AD-13)', () => {
  it('1.2-STATIC-001: src/ contains exactly the five sanctioned modules (+ index barrel), nothing else', () => {
    const moduleNames = listSrcModuleFiles()
      .filter((f) => !ALLOWED_NON_MODULE_FILES.has(f))
      .map((f) => f.replace(/\.ts$/, ''))
      .sort();
    expect(moduleNames).toEqual([...SANCTIONED].sort());
  });

  it('1.2-STATIC-002: no module imports business/provider/UI/DB/network code or an @mogintel sibling', () => {
    for (const mod of SANCTIONED) {
      const file = join(SRC, `${mod}.ts`);
      expect(existsSync(file), `${mod}.ts must exist`).toBe(true);
      const src = readFileSync(file, 'utf8');
      for (const source of parseImportSources(src)) {
        const isRelative = source.startsWith('.');
        const isNodeBuiltin = source.startsWith('node:');
        // Only sanctioned third-party runtime dep is zod; everything else bare is forbidden.
        if (!isRelative && !isNodeBuiltin) {
          expect(source === 'zod', `${mod}.ts imports non-sanctioned bare dep '${source}'`).toBe(true);
        }
        for (const { pattern, label } of FORBIDDEN_IMPORT_PATTERNS) {
          expect(pattern.test(source), `${mod}.ts must not import ${label} ('${source}')`).toBe(false);
        }
      }
    }
  });

  it('1.2-STATIC-003: tokens exports a non-empty CANONICAL_JSON_CORPUS_VERSION string', async () => {
    const mod = (await import('../../src/tokens')) as { CANONICAL_JSON_CORPUS_VERSION?: unknown };
    expect(typeof mod.CANONICAL_JSON_CORPUS_VERSION).toBe('string');
    expect((mod.CANONICAL_JSON_CORPUS_VERSION as string).length).toBeGreaterThan(0);
  });

  it('1.2-STATIC-004: tokens publishes the canonical TTL_CONFIG === 600 and CLOCK_SKEW_SECONDS === 30', async () => {
    const mod = (await import('../../src/tokens')) as { TTL_CONFIG?: unknown; CLOCK_SKEW_SECONDS?: unknown };
    expect(mod.TTL_CONFIG).toBe(600);
    expect(mod.CLOCK_SKEW_SECONDS).toBe(30);
  });
});
