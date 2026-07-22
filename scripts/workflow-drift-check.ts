#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

export interface DriftEntry {
  file: string;
  committedHash: string;
  templateHash: string;
  diff?: string;
}

export interface DriftResult {
  exitCode: number;
  drift: DriftEntry[];
}

export interface CheckDriftOptions {
  repoRoot: string;
  templateDir: string;
}

const WORKFLOW_FILES = ['test.yml', 'publish.yml'] as const;

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function checkDrift(opts: CheckDriftOptions): DriftResult {
  const { repoRoot, templateDir } = opts;
  const drift: DriftEntry[] = [];
  let templateMissing = false;

  for (const name of WORKFLOW_FILES) {
    const templatePath = join(templateDir, name);
    if (!existsSync(templatePath)) {
      templateMissing = true;
      continue;
    }
    const templateBytes = readFileSync(templatePath);
    const templateHash = sha256(templateBytes);

    const committedRel = `.github/workflows/${name}`;
    const committedPath = join(repoRoot, committedRel);
    if (!existsSync(committedPath)) {
      drift.push({
        file: committedRel,
        committedHash: '',
        templateHash,
        diff: 'committed workflow missing',
      });
      continue;
    }

    const committedStat = lstatSync(committedPath);
    if (committedStat.isSymbolicLink()) {
      drift.push({
        file: committedRel,
        committedHash: '',
        templateHash,
        diff: 'committed workflow is a symlink — AD-2 requires a committed file',
      });
      continue;
    }

    const committedBytes = readFileSync(committedPath);
    const committedHash = sha256(committedBytes);
    if (committedHash !== templateHash) {
      drift.push({ file: committedRel, committedHash, templateHash });
    }
  }

  if (templateMissing) {
    return { exitCode: 2, drift };
  }
  return { exitCode: drift.length === 0 ? 0 : 1, drift };
}

function parseArgs(argv: string[]): CheckDriftOptions {
  let repoRoot = process.cwd();
  let templateDir: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--repo' || a === '--repo-root') {
      const value = argv[++i];
      if (value === undefined) {
        throw new Error(`workflow-drift-check: ${a} requires a path argument`);
      }
      repoRoot = resolve(value);
    } else if (a === '--templates' || a === '--template-dir') {
      const value = argv[++i];
      if (value === undefined) {
        throw new Error(`workflow-drift-check: ${a} requires a path argument`);
      }
      templateDir = resolve(value);
    }
  }
  if (!templateDir) {
    // In a CONSUMER repo the templates ship inside the installed pk-shared package.
    // In pk-shared's OWN repo that node_modules path never exists (a package is not a
    // dependency of itself) — the templates live at <repoRoot>/scripts/workflow-templates.
    // Fall back to the self-repo path so pk-shared's own drift gate resolves. (Code review 2026-07-21.)
    const installed = resolve(
      repoRoot,
      'node_modules',
      '@mogintel',
      'mcp-pk-shared',
      'scripts',
      'workflow-templates',
    );
    const selfRepo = resolve(repoRoot, 'scripts', 'workflow-templates');
    templateDir = existsSync(installed) ? installed : selfRepo;
  }
  return { repoRoot, templateDir };
}

function main(): void {
  const opts = parseArgs(process.argv.slice(2));
  const result = checkDrift(opts);
  if (result.exitCode === 0) {
    process.stdout.write('workflow-drift-check: OK\n');
    process.exit(0);
  }
  if (result.exitCode === 2) {
    process.stderr.write(
      `workflow-drift-check: template directory missing files at ${opts.templateDir}\n`,
    );
    process.exit(2);
  }
  for (const d of result.drift) {
    process.stderr.write(
      `workflow-drift-check: DRIFT ${d.file} committed=${d.committedHash || '<absent>'} template=${d.templateHash}${d.diff ? ` (${d.diff})` : ''}\n`,
    );
  }
  process.exit(1);
}

const invokedDirectly =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  (process.argv[1].endsWith('workflow-drift-check.ts') ||
    process.argv[1].endsWith('workflow-drift-check.js') ||
    process.argv[1].endsWith('workflow-drift-check'));

if (invokedDirectly) {
  main();
}
