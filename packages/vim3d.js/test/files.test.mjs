import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import { createLoader, references, sceneReferences, words } from '../src/files.js';

const root = new URL('../../../cpp/', import.meta.url);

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

test('version 2 scenes are expanded as vim3d expands them', async () => {
  const texts = {
    'scenes/sub/parts.vim3d': 'vim3d 2\ndefine model PATH\nfile $PATH\nend\ntexture textures/a.ppm'
  };
  const read = async (p) => texts[p] ?? null;
  const scene = [
    'vim3d 2',
    'include parts.vim3d',
    'repeat 2',
    'load channel Channels/x$i.chan',
    'end',
    'model objects/ship.obj',
    'model "my models/boat.obj"'
  ].join('\n');
  assert.deepEqual((await sceneReferences(scene, 'scenes/sub/main', read)).sort(), [
    'Channels/x0.chan', 'Channels/x1.chan', 'my models/boat.obj', 'objects/ship.obj', 'textures/a.ppm'
  ]);
  assert.deepEqual(await sceneReferences('include parts.vim3d\nfile a.obj', 'scenes/sub/main', read), ['a.obj']);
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
  const texts = { 'index.json': '["a.vim3d","b.vim3d"]', 'a.vim3d': 'vim3d 2\ninclude b.vim3d', 'b.vim3d': 'vim3d 2\ninclude a.vim3d' };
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

test('scene text not in a file fetches what it refers to', async () => {
  const loader = createLoader('https://site.test/files/', fromRepo(new Set(['objects/grid.obj'])));
  await loader.preloadScene('file objects/grid.obj\nfile objects/none.obj', '/scenes/inline');
  assert.deepEqual([...loader.files.keys()], ['objects/grid.obj']);
});

test('a scene\'s defines reach the scenes it loads, in order, and no other scene', async () => {
  const texts = {
    'index.json': 'null',
    'scenes/main': 'vim3d 2\ndefine model P\nfile objects/$P.obj\nend\nload scenes/a\nload scenes/b',
    'scenes/a': 'vim3d 2\ndefine more P\ntexture textures/$P.ppm\nend\nmodel ship',
    'scenes/b': 'vim3d 2\nmore wood\ninclude ./../scenes/./c',
    'scenes/c': 'file objects/c.obj',
    'scenes/other': 'vim3d 2\ndefine model P\nfile objects/wrong.obj\nend'
  };
  const asked = [];
  const loader = createLoader('https://site.test/', async (url) => {
    const path = url.pathname.slice(1);
    asked.push(path);
    return texts[path] === undefined ? new Response(null, { status: 404 }) : new Response(texts[path]);
  });
  await loader.preload(['scenes/other']);
  await loader.preload(['scenes/main']);
  for (const path of ['objects/ship.obj', 'textures/wood.ppm', 'scenes/c', 'objects/c.obj']) assert.ok(asked.includes(path), path);
  assert.ok(!asked.includes('objects/wrong.obj'));
});

test('a scene loaded later reads the defines of the scenes loaded before it', async () => {
  const texts = {
    'index.json': 'null',
    'scenes/first': 'vim3d 2\ndefine model P\nfile objects/$P.obj\nend',
    'scenes/second': 'vim3d 2\nmodel ship'
  };
  const asked = [];
  const loader = createLoader('https://site.test/', async (url) => {
    const path = url.pathname.slice(1);
    asked.push(path);
    return texts[path] === undefined ? new Response(null, { status: 404 }) : new Response(texts[path]);
  });
  const defines = new Map();
  await loader.preload(['scenes/first'], defines);
  await loader.preload(['scenes/second'], defines);
  assert.ok(asked.includes('objects/ship.obj'));
});

test('a call reads every body its name has had', async () => {
  const defines = new Map();
  const read = async () => null;
  await sceneReferences('vim3d 2\ndefine model P\nfile objects/$P.obj\nend', 'scenes/a', read, defines);
  const refs = await sceneReferences('vim3d 2\ndefine model P\ntexture textures/$P.ppm\nend\nmodel wood', 'scenes/b', read, defines);
  assert.deepEqual(refs.sort(), ['objects/wood.obj', 'textures/wood.ppm']);
});

const siteLoader = (texts, asked) =>
  createLoader('https://site.test/', async (url) => {
    const path = url.pathname.slice(1);
    asked.push(path);
    return texts[path] === undefined ? new Response(null, { status: 404 }) : new Response(texts[path]);
  });

test('a scene loaded again after new defines is read again', async () => {
  const asked = [];
  const loader = siteLoader({
    'index.json': 'null',
    'scenes/main': 'vim3d 2\nload scenes/child\nload scenes/setup',
    'scenes/setup': 'vim3d 2\ndefine model P\nfile objects/$P.obj\nend\nload scenes/child',
    'scenes/child': 'vim3d 2\nmodel ship'
  }, asked);
  await loader.preload(['scenes/main'], new Map());
  assert.ok(asked.includes('objects/ship.obj'));
});

test('the same define body from two folders includes from each folder', async () => {
  const asked = [];
  const loader = siteLoader({
    'index.json': 'null',
    'scenes/main': 'vim3d 2\nload scenes/a/s\nload scenes/b/s',
    'scenes/a/s': 'vim3d 2\ndefine part\ninclude part\nend\npart',
    'scenes/b/s': 'vim3d 2\ndefine part\ninclude part\nend\npart',
    'scenes/a/part': 'file objects/a.obj',
    'scenes/b/part': 'file objects/b.obj'
  }, asked);
  await loader.preload(['scenes/main'], new Map());
  assert.ok(asked.includes('objects/a.obj') && asked.includes('objects/b.obj'));
});

test('scenes that load each other while defines keep growing still finish', async () => {
  const asked = [];
  const loader = siteLoader({
    'index.json': 'null',
    'scenes/a': 'vim3d 2\nload scenes/b',
    'scenes/b': 'vim3d 2\nload scenes/a'
  }, asked);
  let grown = 0;
  class Growing extends Map {
    values() {
      grown++;
      return [Array(grown)][Symbol.iterator]();
    }
  }
  await loader.preload(['scenes/a'], new Growing());
  assert.ok(grown < 100);
});
