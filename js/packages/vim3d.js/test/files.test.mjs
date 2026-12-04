import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import { createLoader, references, resolve, words } from '../src/files.js';

const root = new URL('../../../../', import.meta.url);

test('words follow the scene format', () => {
  assert.deepEqual(words(':file "my models/ship.obj"  # a ship'), ['file', 'my models/ship.obj']);
  assert.deepEqual(words('name a#b'), ['name', 'a#b']);
});

test('references finds every command that reads a file', () => {
  const scene = [
    'include lights.vim3d',
    'file objects/sphere.obj',
    'o objects/grid.obj',
    'texture textures/wood.ppm',
    'load channel Channels/sinc.chan',
    'load scenes/space',
    'at 10 file objects/track.obj',
    'poly group texture 0 4 textures/stone.ppm',
    '# file objects/commented.obj',
    'add sphere'
  ].join('\n');
  assert.deepEqual(references(scene), [
    'lights.vim3d', 'objects/sphere.obj', 'objects/grid.obj', 'textures/wood.ppm',
    'Channels/sinc.chan', 'scenes/space', 'objects/track.obj', 'textures/stone.ppm'
  ]);
  assert.deepEqual(references('mtllib ship.mtl\nv 0 0 0', 'objects/ship.obj'), ['ship.mtl']);
});

test('a $i or $PARAM reference matches the index', () => {
  const index = new Set(['Channels/x0.chan', 'Channels/x1.chan', 'Channels/sinc.chan']);
  assert.deepEqual(resolve('Channels/x$i.chan', index), ['Channels/x0.chan', 'Channels/x1.chan']);
  assert.deepEqual(resolve('./scenes/tutorial', index), ['scenes/tutorial']);
});

const fromRepo = (allow) => async (url) => {
  const path = url.href.slice('https://site.test/files/'.length);
  if (path === 'index.json') return new Response(JSON.stringify([...allow]));
  try {
    return new Response(await readFile(new URL(decodeURIComponent(path), root)));
  } catch {
    return new Response(null, { status: 404 });
  }
};

test('a scene fetches only itself and the files it refers to', async () => {
  const index = JSON.parse(await readFile(new URL('../dist/files/index.json', import.meta.url), 'utf8').catch(() => '[]'));
  const asked = [];
  const fetchRepo = fromRepo(new Set(index.length ? index : ['scenes/lightsScene', 'objects/grid.obj']));
  const loader = createLoader('https://site.test/files/', (url) => { asked.push(url.pathname); return fetchRepo(url); });
  await loader.preload(['scenes/lightsScene']);
  assert.deepEqual([...loader.files.keys()].sort(), ['objects/grid.obj', 'scenes/lightsScene']);
  assert.ok(!asked.some((p) => p.includes('tutorial')));
});

test('includes that loop are fetched once and finish', async () => {
  const texts = { 'index.json': '["a.vim3d","b.vim3d"]', 'a.vim3d': 'include b.vim3d', 'b.vim3d': 'include a.vim3d' };
  let count = 0;
  const loader = createLoader('https://site.test/', async (url) => {
    count++;
    return new Response(texts[url.pathname.slice(1)]);
  });
  await loader.preload(['a.vim3d']);
  assert.deepEqual([...loader.files.keys()].sort(), ['a.vim3d', 'b.vim3d']);
  assert.equal(count, 3);
});

test('files fetched before and after attaching land in the file system', async () => {
  const written = {};
  const FS = { mkdirTree() {}, writeFile: (path, bytes) => { written[path] = bytes.length; } };
  const loader = createLoader('https://site.test/', async (url) => new Response(url.pathname === '/index.json' ? 'null' : 'x'));
  await loader.preload(['scenes/one']);
  loader.attach(FS);
  await loader.preload(['scenes/two']);
  assert.deepEqual(Object.keys(written).sort(), ['/scenes/one', '/scenes/two']);
});
