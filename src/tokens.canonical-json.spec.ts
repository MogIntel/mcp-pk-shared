/**
 * Red-phase UNIT spec — Story 1.2 canonical-JSON serializer + golden corpus (AC7, AC8).
 *
 * Test IDs:
 *   1.2-UNIT-009  canonicalJsonStringify is byte-identical for semantically-equal objects (any key order).
 *   1.2-UNIT-010  Golden-corpus round-trip: every {input, expectedBytes} pair reproduces its bytes.
 *
 * Red signal today: ./tokens does not exist → collection failure. Once tokens.ts lands, UNIT-010
 * additionally stays red until dev-story authors the byte-sensitive fixture
 * test/fixtures/canonical-json-golden.json (commit LF; compare bytes, not parsed objects).
 *
 * globals:false → import the test API from 'vitest' explicitly.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { canonicalJsonStringify, CANONICAL_JSON_CORPUS_VERSION } from './tokens';

interface GoldenPair {
  input: unknown;
  expectedBytes: string;
}
interface GoldenCorpus {
  version: string;
  pairs: GoldenPair[];
}

const CORPUS_PATH = resolve(__dirname, '../test/fixtures/canonical-json-golden.json');

describe('Story 1.2 — canonical-JSON serializer (AC7, AC8)', () => {
  it('1.2-UNIT-009: byte-identical output for semantically-equal objects with different key order', () => {
    // top-level key reorder
    expect(canonicalJsonStringify({ a: 1, b: 2 })).toBe(canonicalJsonStringify({ b: 2, a: 1 }));
    // recursive: nested key order is normalized too
    expect(canonicalJsonStringify({ x: { p: 1, q: 2 }, y: 3 })).toBe(
      canonicalJsonStringify({ y: 3, x: { q: 2, p: 1 } }),
    );
    // sorted keys, no insignificant whitespace, JSON-spec output
    expect(canonicalJsonStringify({ b: 2, a: 1 })).toBe('{"a":1,"b":2}');
  });

  it('1.2-UNIT-010: golden-corpus round-trip — every pair reproduces its expected bytes', () => {
    const raw = readFileSync(CORPUS_PATH, 'utf8'); // ENOENT until dev-story authors the fixture (red)
    const corpus = JSON.parse(raw) as GoldenCorpus;

    // corpus is versioned and consumers assert the version matches the library constant (T-C6).
    expect(corpus.version).toBe(CANONICAL_JSON_CORPUS_VERSION);
    // must cover the four documented edge classes: unicode keys, negative numbers, deep nesting, floats.
    expect(corpus.pairs.length).toBeGreaterThanOrEqual(4);

    for (const { input, expectedBytes } of corpus.pairs) {
      expect(canonicalJsonStringify(input)).toBe(expectedBytes);
    }
  });
});
