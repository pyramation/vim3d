import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dist = join(__dirname, '../dist');

test('both package entries resolve and run in Node ESM and CommonJS', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'vim3d-parser-package-'));
  try {
    const scope = join(cwd, 'node_modules', '@vim3d');
    mkdirSync(scope, { recursive: true });
    symlinkSync(dist, join(scope, 'parser'), 'junction');

    execFileSync(process.execPath, ['--input-type=module', '--eval', `
    import assert from 'node:assert/strict';
    import { words } from '@vim3d/parser';
    import { readFile } from '@vim3d/parser/node';
    assert.match(import.meta.resolve('@vim3d/parser'), /\\/esm\\/index\\.js$/);
    assert.match(import.meta.resolve('@vim3d/parser/node'), /\\/esm\\/node\\.js$/);
    assert.deepEqual(words(':add cube'), ['add', 'cube']);
    assert.equal(readFile('missing.vim3d'), null);
    `], { cwd });

    execFileSync(process.execPath, ['--input-type=commonjs', '--eval', `
    const assert = require('node:assert/strict');
    const { join } = require('node:path');
    const { words } = require('@vim3d/parser');
    const { readFile } = require('@vim3d/parser/node');
    assert.equal(require.resolve('@vim3d/parser'), join(process.argv[1], 'index.js'));
    assert.equal(require.resolve('@vim3d/parser/node'), join(process.argv[1], 'node.js'));
    assert.deepEqual(words(':add cube'), ['add', 'cube']);
    assert.equal(readFile('missing.vim3d'), null);
    `, dist], { cwd });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
