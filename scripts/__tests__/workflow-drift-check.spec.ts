/**
 * Red-phase spec for Story 1.1 workflow-drift-check.
 *
 * Test IDs covered:
 *   - 1.1-STATIC-005  .github/workflows/{test,publish}.yml in every repo are files,
 *                     hash-matched to templates in mcp-pk-shared/scripts/workflow-templates/.
 *                     Enforced per-PR (cadence decided per test-design §3 NFR clarification).
 *
 * Contract for scripts/workflow-drift-check.ts (module dev-story implements):
 *
 *   export interface DriftEntry {
 *     file: string;              // repo-relative workflow path
 *     committedHash: string;     // SHA-256 of committed file bytes
 *     templateHash: string;      // SHA-256 of template file bytes
 *     diff?: string;             // optional short diff
 *   }
 *
 *   export interface DriftResult {
 *     exitCode: number;          // 0 on match, 1 on drift, 2 on template missing
 *     drift: DriftEntry[];       // empty on match
 *   }
 *
 *   export function checkDrift(opts: {
 *     repoRoot: string;
 *     templateDir: string;
 *   }): DriftResult;
 *
 * Red-phase signal: the module does not yet exist. Import fails at collection.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { checkDrift } from '../workflow-drift-check';

const TEMPLATE_DIR = resolve(__dirname, '../workflow-templates');

const CANONICAL_TEST_YML = `name: test
on: [pull_request]
permissions:
  contents: read
jobs:
  test:
    runs-on: ubuntu-24.04
    env:
      NPM_CONFIG_IGNORE_SCRIPTS: 'true'
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '22'
      - run: npm install --ignore-scripts
      - run: npx --no-install workflow-drift-check
      - run: npm run lint
      - run: npm run typecheck
      - run: npm run test:unit
`;

const CANONICAL_PUBLISH_YML = `name: publish
on:
  push:
    tags: ['v*.*.*']
permissions:
  id-token: write
  contents: read
jobs:
  publish:
    runs-on: ubuntu-24.04
    env:
      NPM_CONFIG_IGNORE_SCRIPTS: 'true'
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '22'
          registry-url: 'https://registry.npmjs.org/'
      - name: Publish with provenance (automation token; scope 2FA enforced for human publishes via npm access set mfa=publish)
        env:
          NODE_AUTH_TOKEN: \${{ secrets.NPM_TOKEN }}
        run: npm publish --provenance --access public
`;

let templateDir: string;
let repoRoot: string;

function writeAt(root: string, rel: string, content: string): void {
  const abs = join(root, rel);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, content, 'utf8');
}

beforeEach(() => {
  // Build an in-memory template dir (mirrors mcp-pk-shared/scripts/workflow-templates/).
  templateDir = mkdtempSync(join(tmpdir(), 'drift-template-'));
  writeFileSync(join(templateDir, 'test.yml'), CANONICAL_TEST_YML, 'utf8');
  writeFileSync(join(templateDir, 'publish.yml'), CANONICAL_PUBLISH_YML, 'utf8');

  // Build a canonical consumer repo — workflows hash-identical to templates.
  repoRoot = mkdtempSync(join(tmpdir(), 'drift-consumer-'));
  writeAt(repoRoot, '.github/workflows/test.yml', CANONICAL_TEST_YML);
  writeAt(repoRoot, '.github/workflows/publish.yml', CANONICAL_PUBLISH_YML);
});

afterEach(() => {
  rmSync(templateDir, { recursive: true, force: true });
  rmSync(repoRoot, { recursive: true, force: true });
});

describe('1.1-STATIC-005 — workflow drift check (per-PR cadence)', () => {
  it('exits 0 with empty drift list when committed workflows match templates', () => {
    const result = checkDrift({ repoRoot, templateDir });
    expect(result.exitCode).toBe(0);
    expect(result.drift).toEqual([]);
  });

  it('exits non-zero when test.yml has been hand-edited', () => {
    appendFileSync(
      join(repoRoot, '.github/workflows/test.yml'),
      '\n# rogue hand-edit — should trip drift check\n',
      'utf8',
    );
    const result = checkDrift({ repoRoot, templateDir });
    expect(result.exitCode).not.toBe(0);
    expect(result.drift).toHaveLength(1);
    expect(result.drift[0].file).toBe('.github/workflows/test.yml');
    expect(result.drift[0].committedHash).not.toBe(result.drift[0].templateHash);
  });

  it('exits non-zero when publish.yml has been hand-edited', () => {
    appendFileSync(
      join(repoRoot, '.github/workflows/publish.yml'),
      '\n# rogue hand-edit\n',
      'utf8',
    );
    const result = checkDrift({ repoRoot, templateDir });
    expect(result.exitCode).not.toBe(0);
    expect(result.drift.map((d) => d.file)).toContain(
      '.github/workflows/publish.yml',
    );
  });

  it('reports both files when both drift', () => {
    appendFileSync(join(repoRoot, '.github/workflows/test.yml'), '\n# x\n', 'utf8');
    appendFileSync(join(repoRoot, '.github/workflows/publish.yml'), '\n# y\n', 'utf8');
    const result = checkDrift({ repoRoot, templateDir });
    expect(result.exitCode).not.toBe(0);
    expect(result.drift.map((d) => d.file).sort()).toEqual([
      '.github/workflows/publish.yml',
      '.github/workflows/test.yml',
    ]);
  });

  it('exits with template-missing code (2) when a template file is absent', () => {
    rmSync(join(templateDir, 'publish.yml'));
    const result = checkDrift({ repoRoot, templateDir });
    expect(result.exitCode).toBe(2);
  });

  it('does NOT accept a symlink swap as matching (AD-2: committed files only)', () => {
    // Delete the file and replace with a symlink to the template.
    rmSync(join(repoRoot, '.github/workflows/test.yml'));
    // AD-2 explicitly forbids symlinked workflow files: a rogue symlink must count as drift.
    symlinkSync(join(templateDir, 'test.yml'), join(repoRoot, '.github/workflows/test.yml'));
    const result = checkDrift({ repoRoot, templateDir });
    expect(result.exitCode).not.toBe(0);
    expect(result.drift[0].file).toBe('.github/workflows/test.yml');
  });

  it('SHA-256 hash reported in DriftEntry is byte-stable across identical inputs', () => {
    // Confirm the hash column is a real SHA-256, not a stub value.
    appendFileSync(join(repoRoot, '.github/workflows/test.yml'), '\n# drift\n', 'utf8');
    const first = checkDrift({ repoRoot, templateDir });
    const second = checkDrift({ repoRoot, templateDir });
    expect(first.drift[0].committedHash).toBe(second.drift[0].committedHash);
    expect(first.drift[0].committedHash).toMatch(/^[a-f0-9]{64}$/);
  });
});
