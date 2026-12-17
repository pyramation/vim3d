import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { closeSync, copyFileSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync, writeSync } from 'node:fs';
import { request } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const cli = resolve(__dirname, '../dist/cli.js');
const fixtures = resolve(__dirname, '../__fixtures__');

let directory: string;
let child: ChildProcess | undefined;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'vim3d-view-'));
  copyFileSync(join(fixtures, 'orbit.vim3d'), join(directory, 'orbit.vim3d'));
  copyFileSync(join(fixtures, 'orbit.tex'), join(directory, 'orbit.tex'));
});

afterEach(() => {
  child?.kill('SIGKILL');
  child = undefined;
  rmSync(directory, { recursive: true, force: true });
});

function serve(...args: string[]): Promise<string> {
  child = spawn(process.execPath, [cli, 'view', join(directory, 'orbit.vim3d'), '--port', '0', '--no-open', ...args]);
  return new Promise((done, fail) => {
    let output = '';
    child!.stdout!.on('data', chunk => {
      output += chunk;
      const url = /http:\/\/\S+\//.exec(output);
      if (url) done(url[0]);
    });
    child!.stderr!.on('data', chunk => { output += chunk; });
    child!.on('exit', code => fail(new Error(`exited ${code}: ${output}`)));
  });
}

function stop(): Promise<number | null> {
  return new Promise(done => {
    child!.once('exit', code => done(code));
    child!.kill('SIGTERM');
  });
}

test('serves the scene in the Three.js viewer by default', async () => {
  const url = await serve();
  expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);

  const html = await (await fetch(url)).text();
  expect(html).toContain('<script src="/threejs.js">');
  const script = await fetch(url + 'threejs.js');
  expect(script.headers.get('content-type')).toContain('javascript');
  expect((await script.text()).length).toBeGreaterThan(10_000);
  expect((await fetch(url + 'blocks.js')).status).toBe(404);

  const scene = await (await fetch(url + 'scene.json')).json();
  expect(scene).toMatchObject({ name: 'orbit.vim3d', fps: 30 });
  expect(JSON.stringify(scene.graph)).toContain('moving-cube');

  expect(await stop()).toBe(0);
});

test('serves only the relative environment map referenced by the loaded scene', async () => {
  const asset = '#?RADIANCE';
  const scene = join(directory, 'orbit.vim3d');
  const source = readFileSync(scene, 'utf8');
  writeFileSync(scene, source + '\nworld environment hdr studio.hdr\n');
  writeFileSync(join(directory, 'studio.hdr'), asset);
  writeFileSync(join(directory, 'private.exr'), 'unreferenced');
  const url = await serve();
  const response = await fetch(url + 'studio.hdr');
  expect(response.headers.get('content-type')).toBe('application/octet-stream');
  expect(await response.text()).toBe(asset);
  expect((await fetch(url + 'private.exr')).status).toBe(404);
  expect((await fetch(url + 'orbit.vim3d')).status).toBe(404);
  writeFileSync(scene, source + '\nworld environment hdr private.exr\n');
  expect((await fetch(url + 'scene.json')).status).toBe(200);
  expect((await fetch(url + 'studio.hdr')).status).toBe(404);
  expect(await (await fetch(url + 'private.exr')).text()).toBe('unreferenced');
  expect(await stop()).toBe(0);
});

test('serves a backslash-authored environment map at its browser URL', async () => {
  const asset = '#?RADIANCE';
  const scene = join(directory, 'orbit.vim3d');
  writeFileSync(scene, readFileSync(scene, 'utf8') + '\nworld environment hdr assets\\studio.hdr\n');
  mkdirSync(join(directory, 'assets'));
  writeFileSync(join(directory, 'assets', 'studio.hdr'), asset);
  const url = await serve();
  for (const path of ['assets/studio.hdr', 'assets%5Cstudio.hdr']) {
    const response = await fetch(url + path);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(asset);
  }
  expect((await fetch(url + 'assets%5C..%5C..%5Cstudio.hdr')).status).toBe(404);
  expect(await stop()).toBe(0);
});

test('--use adds a project\'s own asset package, serves it to the browser, and loads it again when it is saved', async () => {
  const starter = resolve(__dirname, '../../../starter/own');
  const module = join(directory, 'crates.mjs'), text = readFileSync(join(starter, 'crates.mjs'), 'utf8');
  writeFileSync(module, text);
  copyFileSync(join(starter, 'crates.vim3d'), join(directory, 'orbit.vim3d'));
  const url = await serve('--use', module);
  const scene = await (await fetch(url + 'scene.json')).json();
  expect(scene).toMatchObject({ use: ['/use/0.mjs?v=1'], graph: { context: 'vim3d' } });
  expect(JSON.stringify(scene.graph)).toContain('geo:crate');
  expect(await (await fetch(url + 'use/0.mjs?v=1')).text()).toBe(text);
  expect((await fetch(url + 'use/1.mjs')).status).toBe(404);
  // Saved with its node under another name, the scene no longer compiles: the package was read again.
  writeFileSync(module, text.replace("type: 'geo:crate'", "type: 'geo:chest'"));
  utimesSync(module, new Date(), new Date(Date.now() + 5000));
  const again = await (await fetch(url + 'scene.json')).json();
  expect(JSON.stringify(again.diagnostics)).toContain('Unknown node type in /geo: geo:crate');
  // A package that cannot be read is told in the picture's place, and read again once it is mended.
  writeFileSync(module, 'export default function (');
  utimesSync(module, new Date(), new Date(Date.now() + 9000));
  expect((await (await fetch(url + 'scene.json')).json()).diagnostics[0]).toMatchObject({ code: 'invalid-package' });
  writeFileSync(module, text);
  utimesSync(module, new Date(), new Date(Date.now() + 13000));
  expect(await (await fetch(url + 'scene.json')).json()).toMatchObject({ use: ['/use/0.mjs?v=3'], graph: { context: 'vim3d' } });
  expect(await stop()).toBe(0);
});

test('compiles a streamed scene with host builder definitions and serves the browser module', async () => {
  const plugin = join(directory, 'builders.mjs');
  const module = "export default [{ type: 'geo:buildings', props: [{ name: 'height', type: 'number' }], build() {} }];";
  writeFileSync(plugin, module);
  writeFileSync(join(directory, 'orbit.vim3d'), [
    'node /geo/parcels source:tiles',
    'set config {"kind":"ogc-features","url":"https://example.com/acme/items","bounds":[-76,39,-74,41],"origin":{"lat":40,"lon":-75,"elevation":0}}',
    'node /geo/buildings geo:buildings', 'set height 10',
    'connect /geo/parcels/source /geo/buildings/source',
  ].join('\n'));
  const url = await serve('--builders', plugin);
  const scene = await (await fetch(url + 'scene.json')).json();
  expect(scene).toMatchObject({ builders: '/tile-builders.mjs', graph: { context: 'vim3d' } });
  expect(JSON.stringify(scene.graph)).toContain('source:tiles');
  expect(await (await fetch(url + 'tile-builders.mjs')).text()).toBe(module);
  expect(await stop()).toBe(0);
});

test('serves both named source edges for a --builders registration', async () => {
  const plugin = join(directory, 'builders.mjs');
  const module = "export default [{ type: 'geo:buildings', sourcePorts: ['streets'], build() {} }];";
  writeFileSync(plugin, module);
  const source = (name: string) => [
    'node /geo/' + name + ' source:tiles',
    'set config ' + JSON.stringify({ kind: 'ogc-features', url: 'https://example.com/acme/' + name,
      bounds: [-76, 39, -74, 41], origin: { lat: 40, lon: -75, elevation: 0 } }),
  ];
  writeFileSync(join(directory, 'orbit.vim3d'), [
    ...source('footprints'), ...source('streets'),
    'node /geo/buildings geo:buildings',
    'connect /geo/footprints/source /geo/buildings/source',
    'connect /geo/streets/source /geo/buildings/streets',
  ].join('\n'));
  const url = await serve('--builders', plugin);
  const scene = await (await fetch(url + 'scene.json')).json();
  const geo = scene.graph.nodes.find((node: { name: string }) => node.name === 'geo');
  for (const [node, input] of [['footprints', 'source'], ['streets', 'streets']]) {
    expect(geo.edges).toContainEqual({
      src: { node, port: 'source' },
      dst: { node: 'buildings', port: JSON.stringify(['connect', input]) },
    });
  }
  expect(await (await fetch(url + 'tile-builders.mjs')).text()).toBe(module);
  expect(await stop()).toBe(0);
});

test('serves a Blocks page that composes the LaTeX2JS and Vim3D registries', async () => {
  const url = await serve('--blocks', '--tex', join(directory, 'orbit.tex'));

  expect(await (await fetch(url)).text()).toContain('<script src="/blocks.js">');
  const bundle = await (await fetch(url + 'blocks.js')).text();
  expect(bundle).toContain('latex2js:Tex');
  expect(bundle).toContain('vim3d:Scene');

  const { document } = await (await fetch(url + 'document.json')).json();
  const [caption, scene] = document.page.children;
  expect(caption).toMatchObject({ type: 'latex2js:Tex', props: { content: readFileSync(join(directory, 'orbit.tex'), 'utf8') } });
  expect(scene.type).toBe('vim3d:Scene');
  expect(scene.props.scene).toEqual((await (await fetch(url + 'scene.json')).json()).graph);

  expect(await stop()).toBe(0);
});

test('tells the page to reload when the scene changes', async () => {
  const url = await serve();
  const events = await fetch(url + 'events');
  const reader = events.body!.getReader();
  const decoder = new TextDecoder();
  expect(decoder.decode((await reader.read()).value)).toContain('connected');

  writeFileSync(join(directory, 'orbit.vim3d'), readFileSync(join(directory, 'orbit.vim3d'), 'utf8').replaceAll('moving-cube', 'renamed-cube'));
  expect(decoder.decode((await reader.read()).value)).toContain('data: change');
  expect(JSON.stringify((await (await fetch(url + 'scene.json')).json()).graph)).toContain('renamed-cube');

  await reader.cancel();
  expect(await stop()).toBe(0);
});

function collect(reader: ReadableStreamDefaultReader<Uint8Array>): () => string {
  let text = '';
  const decoder = new TextDecoder();
  void (async () => {
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) text += decoder.decode(chunk.value);
  })().catch(() => undefined);
  return () => text;
}

const until = async (condition: () => boolean, ms: number) => {
  for (const end = Date.now() + ms; !condition() && Date.now() < end;) await new Promise(done => setTimeout(done, 25));
  return condition();
};

test('reloads for nested includes but not for unrelated files', async () => {
  mkdirSync(join(directory, 'parts'));
  writeFileSync(join(directory, 'parts', 'marker.inc'), 'add cube\nname marker\n');
  writeFileSync(join(directory, 'orbit.vim3d'), readFileSync(join(directory, 'orbit.vim3d'), 'utf8') + 'include parts/marker.inc\n');
  const url = await serve();
  expect(JSON.stringify((await (await fetch(url + 'scene.json')).json()).graph)).toContain('marker');
  const reader = (await fetch(url + 'events')).body!.getReader();
  const events = collect(reader);
  expect(await until(() => events().includes('connected'), 2000)).toBe(true);

  writeFileSync(join(directory, 'notes.txt'), 'unrelated');
  expect(await until(() => events().includes('change'), 500)).toBe(false);

  writeFileSync(join(directory, 'parts', 'marker.inc'), 'add cube\nname nested-marker\n');
  expect(await until(() => events().includes('data: change'), 2000)).toBe(true);
  expect(JSON.stringify((await (await fetch(url + 'scene.json')).json()).graph)).toContain('nested-marker');

  await reader.cancel();
  expect(await stop()).toBe(0);
});

test('watches nested imports and serves their rebased textures without following symlink escapes', async () => {
  const outside = mkdtempSync(join(tmpdir(), 'vim3d-view-outside-'));
  try {
    mkdirSync(join(directory, 'parts', 'shared'), { recursive: true });
    writeFileSync(join(directory, 'orbit.vim3d'), 'import parts/wing.vim3d as west');
    writeFileSync(join(directory, 'parts', 'wing.vim3d'), 'import shared/room.vim3d as room');
    const room = join(directory, 'parts', 'shared', 'room.vim3d');
    writeFileSync(room, 'add cube\nname roof\ntexture "roof tile.png"\ntexture normal escape.png');
    writeFileSync(join(directory, 'parts', 'shared', 'roof tile.png'), 'texture');
    writeFileSync(join(outside, 'private.png'), 'outside');
    symlinkSync(join(outside, 'private.png'), join(directory, 'parts', 'shared', 'escape.png'));

    const url = await serve();
    const graph = async () => JSON.stringify((await (await fetch(url + 'scene.json')).json()).graph);
    expect(await graph()).toContain('parts/shared/roof tile.png');
    const texture = await fetch(url + 'parts/shared/roof%20tile.png');
    expect(texture.headers.get('content-type')).toBe('image/png');
    expect(await texture.text()).toBe('texture');
    expect((await fetch(url + 'parts/shared/escape.png')).status).toBe(404);
    expect((await fetch(url + 'parts/shared/room.vim3d')).status).toBe(404);
    const reader = (await fetch(url + 'events')).body!.getReader();
    const events = collect(reader);
    expect(await until(() => events().includes('connected'), 2000)).toBe(true);
    writeFileSync(room, 'add cube\nname new-roof');
    expect(await until(() => events().includes('data: change'), 2000)).toBe(true);
    expect(await graph()).toContain('new-roof');
    await reader.cancel();
    expect(await stop()).toBe(0);
  } finally {
    rmSync(outside, { recursive: true, force: true });
  }
});

test('serves only referenced textures, including timed assets, and refreshes the allowlist', async () => {
  const scene = join(directory, 'orbit.vim3d');
  for (const name of ['day.png', 'night.png', 'private.png']) writeFileSync(join(directory, name), name);
  writeFileSync(scene, 'add cube\ntexture day.png\nat 2 texture night.png');
  const url = await serve();
  const status = async (name: string) => (await fetch(url + name)).status;
  expect(await status('private.png')).toBe(404);
  expect(await status('day.png')).toBe(200);
  expect(await status('night.png')).toBe(200);
  writeFileSync(scene, 'add cube\ntexture private.png');
  expect(await status('scene.json')).toBe(200);
  expect(await status('day.png')).toBe(404);
  expect(await status('night.png')).toBe(404);
  expect(await status('private.png')).toBe(200);
  expect(await stop()).toBe(0);
});

test('serves declared projector images, byte ranges of MP4s, and only named sequence frames', async () => {
  writeFileSync(join(directory, 'orbit.vim3d'), [
    'node /img/still img:image', 'set asset still.png',
    'node /img/clip img:video', 'set asset clip.mp4',
    'node /img/slides img:sequence', 'set asset "slide-##.png"', 'set first 8', 'set count 2',
    'node /obj/projector obj:projector', 'connect /img/clip/media /obj/projector/source',
  ].join('\n'));
  for (const name of ['still.png', 'clip.mp4', 'private.mp4', 'slide-08.png', 'slide-09.png', 'slide-10.png']) {
    writeFileSync(join(directory, name), name);
  }
  const url = await serve();
  for (const name of ['still.png', 'slide-08.png', 'slide-09.png']) {
    const response = await fetch(url + name);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(await response.text()).toBe(name);
  }
  const video = await fetch(url + 'clip.mp4', { headers: { Range: 'bytes=1-3' } });
  expect(video.status).toBe(206);
  expect(video.headers.get('content-type')).toBe('video/mp4');
  expect(video.headers.get('content-range')).toBe('bytes 1-3/8');
  expect(await video.text()).toBe('lip');
  for (const name of ['private.mp4', 'slide-10.png']) expect((await fetch(url + name)).status).toBe(404);
  expect(await stop()).toBe(0);
});

test('streams an MP4 byte range beyond the 2 GiB Buffer limit', async () => {
  writeFileSync(join(directory, 'orbit.vim3d'), 'node /img/clip img:video\nset asset large.mp4\n');
  const start = 2 ** 31;
  const file = openSync(join(directory, 'large.mp4'), 'w');
  try {
    writeSync(file, 'tail', start);
  } finally {
    closeSync(file);
  }
  const url = await serve();
  const video = await fetch(url + 'large.mp4', { headers: { Range: 'bytes=-4' } });
  expect(video.status).toBe(206);
  expect(video.headers.get('content-range')).toBe(`bytes ${start}-${start + 3}/${start + 4}`);
  expect(await video.text()).toBe('tail');
  const invalid = await fetch(url + 'large.mp4', { headers: { Range: `bytes=${start + 4}-` } });
  expect(invalid.status).toBe(416);
  expect(invalid.headers.get('content-range')).toBe(`bytes */${start + 4}`);
  expect(await stop()).toBe(0);
});

test('serves rebased storey and roof textures from imported geometry', async () => {
  const parts = join(directory, 'parts');
  const assets = join(parts, 'details');
  mkdirSync(assets, { recursive: true });
  writeFileSync(join(directory, 'orbit.vim3d'), 'import parts/building.vim3d as hall');
  writeFileSync(join(parts, 'building.vim3d'), 'include details/geometry');
  writeFileSync(join(assets, 'geometry'), [
    'node /geo/hall geo:stack',
    'set footprint [[0,0],[4,0],[4,4],[0,4]]',
    'set storeys [{"height":4,"material":"wall.png"},{"height":3,"material":"builtin:brick"},{"height":2,"material":"https://example.test/wall.png"}]',
    'set roof "cap tile.png"',
    'add geo',
    'connect /geo/hall/geometry /obj/geo1/geometry',
    'node /geo/annex geo:extrude',
    'set footprint [[0,0],[2,0],[2,2],[0,2]]',
    'set /geo/annex/roof annex.png',
    'add geo',
    'connect /geo/annex/geometry /obj/geo2/geometry',
  ].join('\n'));
  for (const asset of ['wall.png', 'cap tile.png', 'annex.png']) writeFileSync(join(assets, asset), asset);
  writeFileSync(join(directory, 'wall.png'), 'unreferenced');

  const url = await serve();
  const { graph } = await (await fetch(url + 'scene.json')).json();
  expect(JSON.stringify(graph)).toContain('builtin:brick');
  expect(JSON.stringify(graph)).toContain('https://example.test/wall.png');
  for (const asset of ['wall.png', 'cap tile.png', 'annex.png']) {
    const response = await fetch(url + 'parts/details/' + encodeURIComponent(asset));
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(asset);
  }
  expect((await fetch(url + 'wall.png')).status).toBe(404);
  expect(await stop()).toBe(0);
});

test('serves referenced root-relative imported textures without allowing symlink escapes or remote URLs', async () => {
  const outside = mkdtempSync(join(tmpdir(), 'vim3d-view-outside-'));
  try {
    mkdirSync(join(directory, 'textures'));
    mkdirSync(join(directory, 'parts'));
    writeFileSync(join(directory, 'orbit.vim3d'), 'import parts/room.vim3d as room');
    writeFileSync(join(directory, 'parts', 'room.vim3d'), [
      'add cube', 'texture /textures/wall.png', 'texture normal /textures/escape.png',
      'texture roughness //textures/private.png',
    ].join('\n'));
    for (const asset of ['wall.png', 'private.png']) writeFileSync(join(directory, 'textures', asset), asset);
    writeFileSync(join(outside, 'escape.png'), 'outside');
    symlinkSync(join(outside, 'escape.png'), join(directory, 'textures', 'escape.png'));

    const url = await serve();
    const wall = await fetch(url + 'textures/wall.png');
    expect(wall.status).toBe(200);
    expect(await wall.text()).toBe('wall.png');
    expect((await fetch(url + 'textures/escape.png')).status).toBe(404);
    expect((await fetch(url + 'textures/private.png')).status).toBe(404);
    expect(await stop()).toBe(0);
  } finally {
    rmSync(outside, { recursive: true, force: true });
  }
});

test('sends the authored camera and background to the viewer', async () => {
  writeFileSync(join(directory, 'orbit.vim3d'), readFileSync(join(directory, 'orbit.vim3d'), 'utf8')
    + 'add camera\nname closeup\nview camera closeup\nview bgcolor 0.1 0.2 0.3\n');
  const url = await serve();
  expect((await (await fetch(url + 'scene.json')).json()).view)
    .toEqual({ camera: '/obj/closeup', backgroundColor: [0.1, 0.2, 0.3] });
  expect(await stop()).toBe(0);

  const blocks = await serve('--blocks');
  const { document } = await (await fetch(blocks + 'document.json')).json();
  expect(document.page.children[1].props).toMatchObject({ camera: '/obj/closeup', backgroundColor: [0.1, 0.2, 0.3] });
  expect(await stop()).toBe(0);
});

test('--no-controls turns camera navigation off in both modes', async () => {
  const url = await serve();
  expect((await (await fetch(url + 'scene.json')).json()).controls).toBeUndefined();
  expect(await stop()).toBe(0);

  const plain = await serve('--no-controls');
  expect((await (await fetch(plain + 'scene.json')).json()).controls).toBe(false);
  expect(await stop()).toBe(0);

  const blocks = await serve('--blocks', '--no-controls');
  const { document } = await (await fetch(blocks + 'document.json')).json();
  expect(document.page.children[1].props.controls).toBe(false);
  expect(await stop()).toBe(0);
});

test('refuses other hostnames and survives malformed requests', async () => {
  const url = new URL(await serve());
  const status = (host: string) => new Promise<number | undefined>((done, fail) => {
    request({ host: url.hostname, port: url.port, path: '/scene.json', headers: { host } }, response => {
      response.resume();
      done(response.statusCode);
    }).on('error', fail).end();
  });
  expect(await status('attacker.example:' + url.port)).toBe(403);
  expect(await status('localhost:' + url.port)).toBe(200);

  await new Promise<void>(done => {
    const socket = connect(Number(url.port), url.hostname, () => socket.end('GET http://[ HTTP/1.1\r\nHost: localhost\r\n\r\n'));
    socket.on('data', () => undefined).on('close', () => done());
  });
  expect((await fetch(url + 'scene.json')).status).toBe(200);
  expect(await stop()).toBe(0);
});

test('reports scene diagnostics instead of serving', () => {
  const path = join(directory, 'broken.vim3d');
  writeFileSync(path, 'vim3d 2\nfrobnicate\n');
  const result = spawnSync(process.execPath, [cli, 'view', path, '--no-open'], { encoding: 'utf8', timeout: 10_000 });
  expect(result).toMatchObject({ status: 1, stdout: '' });
  expect(result.stderr).toContain('broken.vim3d:2:');
});

test.each([
  ['a missing TeX caption', ['--blocks', '--tex', 'missing.tex'], 'missing.tex'],
  ['an out-of-range port', ['--port', '70000'], 'Invalid port: 70000'],
])('exits on %s instead of hanging', (_name, args, message) => {
  const result = spawnSync(process.execPath, [cli, 'view', join(directory, 'orbit.vim3d'), '--no-open', ...args], {
    cwd: directory, encoding: 'utf8', timeout: 10_000,
  });
  expect(result.signal).toBeNull();
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain(message);
});

test('reloads when the target of a symlinked scene changes', async () => {
  const target = join(directory, 'real');
  mkdirSync(target);
  copyFileSync(join(directory, 'orbit.vim3d'), join(target, 'orbit.vim3d'));
  rmSync(join(directory, 'orbit.vim3d'));
  symlinkSync(join(target, 'orbit.vim3d'), join(directory, 'orbit.vim3d'));
  const url = await serve();
  const events = collect((await fetch(url + 'events')).body!.getReader());
  expect(await until(() => events().includes('connected'), 2000)).toBe(true);

  writeFileSync(join(target, 'orbit.vim3d'), readFileSync(join(target, 'orbit.vim3d'), 'utf8').replaceAll('moving-cube', 'linked-cube'));
  expect(await until(() => events().includes('data: change'), 2000)).toBe(true);
  expect(await stop()).toBe(0);
});

test('rejects --tex without --blocks', () => {
  const result = spawnSync(process.execPath, [cli, 'view', join(directory, 'orbit.vim3d'), '--tex', 'orbit.tex'], { encoding: 'utf8' });
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain('--tex requires --blocks');
});

test.each(['blocks-schema', 'blocks-renderer'])('%s stays free of Vim3D and LaTeX2JS', name => {
  const manifest = JSON.parse(readFileSync(join(dirname(require.resolve(`${name}/package.json`)), 'package.json'), 'utf8'));
  const dependencies = Object.keys({ ...manifest.dependencies, ...manifest.peerDependencies });
  expect(dependencies.filter(dependency => /vim3d|latex2/.test(dependency))).toEqual([]);
});
