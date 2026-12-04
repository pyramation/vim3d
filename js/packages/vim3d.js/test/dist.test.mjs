import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { test } from 'node:test';

const dist = new URL('../dist/', import.meta.url);

test('dist holds the wrapper, the Emscripten module and its wasm and data', async () => {
  for (const name of ['index.js', 'index.d.ts', 'vim3d-wasm.js', 'vim3d-wasm.wasm', 'vim3d-wasm.data', 'package.json', 'README.md', 'LICENSE']) {
    assert.ok((await stat(new URL(name, dist))).size > 0, name);
  }
});

test('the module exports the calls the wrapper makes', async () => {
  const js = await readFile(new URL('vim3d-wasm.js', dist), 'utf8');
  for (const name of ['vim3d_resize', 'vim3d_command', 'vim3d_load', 'createVim3dModule']) {
    assert.ok(js.includes(name), name);
  }
});

test('the data package carries the scenes', async () => {
  const js = await readFile(new URL('vim3d-wasm.js', dist), 'utf8');
  assert.ok(js.includes('"/scenes/tutorial"'));
});
