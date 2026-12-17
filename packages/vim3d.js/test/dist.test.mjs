import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { test } from 'node:test';

const dist = new URL('../dist/', import.meta.url);

test('dist holds the wrapper, the Emscripten module and its wasm, and no data bundle', async () => {
  for (const name of ['index.js', 'files.js', 'index.d.ts', 'vim3d-wasm.js', 'vim3d-wasm.wasm', 'package.json', 'README.md', 'LICENSE']) {
    assert.ok((await stat(new URL(name, dist))).size > 0, name);
  }
  await assert.rejects(stat(new URL('vim3d-wasm.data', dist)));
});

test('the module exports the calls the wrapper makes', async () => {
  const js = await readFile(new URL('vim3d-wasm.js', dist), 'utf8');
  for (const name of ['vim3d_resize', 'vim3d_command', 'vim3d_load', 'createVim3dModule']) {
    assert.ok(js.includes(name), name);
  }
  assert.ok(!js.includes('"/scenes/tutorial"'), 'no scenes preloaded into the module');
});

test('the scene files ship as plain files, with an index', async () => {
  const index = JSON.parse(await readFile(new URL('files/index.json', dist), 'utf8'));
  for (const name of ['scenes/tutorial', 'scenes/lightsScene', 'objects/grid.obj', 'Channels/sinc.chan', 'textures/wood.ppm']) {
    assert.ok(index.includes(name), name);
    assert.ok((await stat(new URL('files/' + name, dist))).size > 0, name);
  }
});
