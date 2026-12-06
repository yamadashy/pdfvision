import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CACHE_ROOT_MARKER_CONTENT, CACHE_ROOT_MARKER_NAME, ensureCacheRoot } from '../../src/core/io/cacheRoot.js';

const cacheRootModule = pathToFileURL(resolve(import.meta.dirname, '../../src/core/io/cacheRoot.ts')).href;

// Each child waits for a shared start time per round, then initialises that
// round's fresh root, so every round is a first-run race between processes.
const childScript = `
const { ensureCacheRoot } = await import(${JSON.stringify(cacheRootModule)});
const { roots, startAt, spacingMs } = JSON.parse(process.argv[2]);
const failures = [];
for (let round = 0; round < roots.length; round++) {
  const target = startAt + round * spacingMs;
  while (Date.now() < target) {}
  process.env.PDFVISION_CACHE_DIR = roots[round];
  try {
    ensureCacheRoot();
  } catch (error) {
    failures.push(error instanceof Error ? error.message : String(error));
  }
}
process.stdout.write(JSON.stringify(failures));
`;

function runChild(scriptPath: string, payload: string): Promise<string[]> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [scriptPath, payload], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) reject(new Error(`child exited with ${code}: ${stderr}`));
      else resolvePromise(JSON.parse(stdout) as string[]);
    });
  });
}

describe('cache root concurrent initialisation', () => {
  let sandbox: string;
  let previousCacheDir: string | undefined;

  beforeEach(() => {
    sandbox = mkdtempSync(join(tmpdir(), 'pdfvision-concurrent-root-'));
    previousCacheDir = process.env.PDFVISION_CACHE_DIR;
  });

  afterEach(() => {
    if (previousCacheDir === undefined) delete process.env.PDFVISION_CACHE_DIR;
    else process.env.PDFVISION_CACHE_DIR = previousCacheDir;
    rmSync(sandbox, { recursive: true, force: true });
  });

  // Children import the TypeScript source directly, which needs Node's
  // built-in type stripping.
  it.skipIf(!process.features.typescript)(
    'lets concurrent processes initialise the same fresh root without refusing it',
    async () => {
      const processes = 8;
      const rounds = 20;
      const spacingMs = 40;
      const roots = Array.from({ length: rounds }, (_, round) => join(sandbox, `round-${round}`, 'cache'));
      const scriptPath = join(sandbox, 'child.mjs');
      writeFileSync(scriptPath, childScript);
      // Leave time for every child to start before the first round.
      const payload = JSON.stringify({ roots, startAt: Date.now() + 1500, spacingMs });

      const results = await Promise.all(Array.from({ length: processes }, () => runChild(scriptPath, payload)));

      expect(results.flat()).toEqual([]);
      for (const root of roots) {
        expect(readFileSync(join(root, CACHE_ROOT_MARKER_NAME), 'utf8')).toBe(CACHE_ROOT_MARKER_CONTENT);
        expect(readdirSync(root)).toEqual([CACHE_ROOT_MARKER_NAME]);
      }
    },
    30_000,
  );

  it('adopts an unmarked root holding a concurrent creator staging file', () => {
    const root = join(sandbox, 'cache');
    mkdirSync(root, { mode: 0o700 });
    const staging = join(root, `${CACHE_ROOT_MARKER_NAME}.tmp-${'a'.repeat(24)}`);
    writeFileSync(staging, CACHE_ROOT_MARKER_CONTENT, { mode: 0o600 });
    process.env.PDFVISION_CACHE_DIR = root;

    ensureCacheRoot();

    expect(readFileSync(join(root, CACHE_ROOT_MARKER_NAME), 'utf8')).toBe(CACHE_ROOT_MARKER_CONTENT);
    expect(existsSync(staging)).toBe(true);
  });

  it('still refuses an unmarked root whose staging-named entry is not a regular file', () => {
    const root = join(sandbox, 'cache');
    mkdirSync(root, { mode: 0o700 });
    mkdirSync(join(root, `${CACHE_ROOT_MARKER_NAME}.tmp-${'b'.repeat(24)}`));
    process.env.PDFVISION_CACHE_DIR = root;

    expect(() => ensureCacheRoot()).toThrow(/not an owned single-link marker staging file/);
    expect(existsSync(join(root, CACHE_ROOT_MARKER_NAME))).toBe(false);
  });
});
