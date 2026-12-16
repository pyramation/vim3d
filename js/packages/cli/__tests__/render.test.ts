import { spawnSync } from 'node:child_process';
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const cli = resolve(__dirname, '../dist/cli.js');
const example = resolve(__dirname, '../../../../docs/examples/camera-path.vim3d');

test.each([
  [['--frames', '1:2'], 'Expected --frames <start-end[:step]>'],
  [['--frames', '2-1'], 'Frame range must be in ascending order'],
  [['--frames', '1-2:0'], 'Frame step must be positive'],
  [['--frames', '1-2', '--frame', '1'], 'Use either --frame or --frames, not both'],
  [['--frames', '1-2', '--t', '0.5'], 'exactly one of --t'],
  [['--frames', '1-2', '--frame-count', '2'], '[invalid-frame]'],
  [['--frames', '1-4:2', '--frame-count', '4'], '[invalid-frame] Frame is outside the scene: 4'],
  [['--frames', '4-5', '--frame-count', '4'], '[invalid-frame]'],
  [['--frames', '0-0', '--ao-radius', '0'], 'Invalid --ao-radius'],
  [['--frames', '0-0', '--ao-strength', '2'], 'Invalid --ao-strength'],
  [['--frames', '0-0', '--ao-samples', '2.5'], 'Invalid --ao-samples'],
  [['--frames', '0-0', '--ao-resolution-scale', '0'], 'Invalid --ao-resolution-scale'],
  [['--frames', '0-0', '--shadow-map-size', '1000'], 'Invalid --shadow-map-size'],
  [['--frames', '0-0', '--size', '1200'], 'Invalid --size'],
  [['--frames', '0-0', '--size', '8x9000'], 'Invalid --size'],
] as const)('rejects invalid render arguments %j', (args, message) => {
  const result = spawnSync(process.execPath, [cli, 'render', example, '--out', 'unused', ...args], { encoding: 'utf8' });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(message);
});

test('rejects invalid progress and a camera with no follow constraint before launching Chrome', () => {
  const args = [cli, 'render', example, '--out', 'unused'];
  const invalid = spawnSync(process.execPath, [...args, '--t', '0,1.1'], { encoding: 'utf8' });
  expect(invalid.status).toBe(1);
  expect(invalid.stderr).toContain('Invalid camera path progress');
  const missing = spawnSync(process.execPath, [...args, '--t', '0', '--camera', 'Cam0'], { encoding: 'utf8' });
  expect(missing.status).toBe(1);
  expect(missing.stderr).toContain('[missing-camera-path]');
});

test.each(['shot-0042.png', 'shot-2.png'])('refuses to render over %s before launching Chrome', name => {
  const out = mkdtempSync(join(tmpdir(), 'vim3d-render-test-'));
  try {
    const file = join(out, name);
    writeFileSync(file, 'existing file');
    const result = spawnSync(process.execPath, [
      cli, 'render', example, '--frames', '0-1', '--out', out, '--browser', join(out, 'missing-browser'),
    ], { encoding: 'utf8' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Output directory already contains ' + name);
    expect(result.stderr).toContain('Choose an empty directory or remove the old shots first.');
    expect(result.stdout).toBe('');
    expect(readdirSync(out)).toEqual([name]);
    expect(readFileSync(file, 'utf8')).toBe('existing file');
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

const browserTest = process.platform === 'win32' ? test.skip : test;
browserTest('sends the selected camera poses to Chrome and writes PNGs in progress order', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vim3d-render-test-'));
  const browser = join(dir, 'browser');
  const out = join(dir, 'shots');
  const sceneDir = join(dir, 'scene');
  const scene = join(sceneDir, 'camera.vim3d');
  const png = '89504e470d0a1a0a';
  try {
    mkdirSync(sceneDir);
    copyFileSync(example, scene);
    appendFileSync(scene, '\nao on\nao radius 2\n');
    writeFileSync(join(sceneDir, 'texture.png'), Buffer.from(png, 'hex'));
    writeFileSync(join(sceneDir, 'studio.exr'), 'environment');
    writeFileSync(join(dir, 'outside.png'), Buffer.from(png, 'hex'));
    symlinkSync(join(dir, 'outside.png'), join(sceneDir, 'linked.png'));
    writeFileSync(browser, `#!${process.execPath}
const assert = require('node:assert/strict');
const fs = require('node:fs');
const launch = new URL(process.argv.at(-1));
assert.equal(launch.protocol, 'file:');
const url = new URL(JSON.parse(fs.readFileSync(launch, 'utf8').split('location.replace(')[1].split(')</script>')[0]));
const origin = url.origin;
const route = path => new URL(path, url);
(async () => {
  assert.equal((await fetch(origin + '/render.json')).status, 404);
  assert.equal((await fetch(origin + '/frames/0.json')).status, 404);
  assert.equal((await fetch(origin + '/threejs.js')).status, 404);
  assert.equal((await fetch(origin + '/capture/0', { method: 'POST', headers: { Origin: origin } })).status, 404);
  const texture = await fetch(route('assets/texture.png'));
  assert.equal(texture.headers.get('content-type'), 'image/png');
  assert.equal(Buffer.from(await texture.arrayBuffer()).toString('hex'), '${png}');
  const environment = await fetch(route('assets/studio.exr'));
  assert.equal(environment.headers.get('content-type'), 'application/octet-stream');
  assert.equal(await environment.text(), 'environment');
  assert.equal((await fetch(route('assets/..%2Foutside.png'))).status, 404);
  assert.equal((await fetch(route('assets/linked.png'))).status, 404);
  const data = await (await fetch(route('render.json'))).json();
  assert.equal(data.camera, '/obj/Tour');
  assert.equal(data.count, 2);
  assert.equal(data.frames, undefined);
  assert.deepEqual(data.ambientOcclusion, { radius: 1.25, strength: 0.7, samples: 24, resolutionScale: 0.75 });
  assert.equal(data.shadowMapSize, 1024);
  assert.deepEqual(data.size, [1200, 500]);
  assert.equal((await fetch(route('frames/1.json'))).status, 404);
  const frames = [];
  for (let i = 0; i < data.count; i++) {
    frames.push(await (await fetch(route('frames/' + i + '.json'))).json());
    if (i === data.count - 1) {
      assert.deepEqual(frames.map(frame => frame.frame), [7, 7]);
      assert.deepEqual(frames[0].ambientOcclusion, { enabled: true, radius: 2, strength: 1 });
      assert.deepEqual(frames.map(frame => frame.cameras[1].camera.position), [[12, 1.7, 0], [0, 1.7, 6]]);
    }
    const response = await fetch(route('capture/' + i), {
      method: 'POST', headers: { Origin: origin },
      body: Buffer.concat([Buffer.from('${png}', 'hex'), Buffer.of(i)]),
    });
    assert.equal(response.status, 204);
  }
})().catch(() => process.exit(1));`, { mode: 0o755 });
    const result = spawnSync(process.execPath, [
      cli, 'render', scene, '--t', '1,0.25', '--frame', '7', '--out', out, '--browser', browser,
      '--ao', '--ao-radius', '1.25', '--ao-strength', '0.7', '--ao-samples', '24',
      '--ao-resolution-scale', '0.75', '--shadow-map-size', '1024', '--size', '1200x500',
    ], { encoding: 'utf8', timeout: 5000 });
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(readFileSync(join(out, 'shot-1.png')).toString('hex')).toBe(png + '00');
    expect(readFileSync(join(out, 'shot-2.png')).toString('hex')).toBe(png + '01');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

browserTest('captures authored camera motion and beam animation at each selected frame', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vim3d-render-test-'));
  const browser = join(dir, 'browser');
  const out = join(dir, 'shots');
  const scene = join(dir, 'camera.vim3d');
  const png = '89504e470d0a1a0a';
  try {
    mkdirSync(out);
    writeFileSync(join(out, 'shot-draft.png'), 'unrelated');
    writeFileSync(scene, readFileSync(example, 'utf8') + '\nadd beam\nname Welcome\nexpr /obj/Welcome/intensity "$F / 120"\n');
    writeFileSync(browser, `#!${process.execPath}
const fs = require('node:fs');
const launch = fs.readFileSync(new URL(process.argv.at(-1)), 'utf8');
const url = new URL(JSON.parse(launch.split('location.replace(')[1].split(')</script>')[0]));
(async () => {
  const data = await (await fetch(new URL('render.json', url))).json();
  const frames = [];
  for (let i = 0; i < data.count; i++) {
    frames.push(await (await fetch(new URL('frames/' + i + '.json', url))).json());
    if (i === data.count - 1) fs.writeFileSync(${JSON.stringify(join(dir, 'render.json'))}, JSON.stringify({ ...data, frames }));
    const response = await fetch(new URL('capture/' + i, url), {
      method: 'POST', headers: { Origin: url.origin },
      body: Buffer.concat([Buffer.from('${png}', 'hex'), Buffer.of(i)]),
    });
    if (!response.ok) process.exit(1);
  }
})().catch(() => process.exit(1));`, { mode: 0o755 });
    const result = spawnSync(process.execPath, [
      cli, 'render', scene, '--frames', '0-240:120', '--out', out, '--browser', browser,
    ], { encoding: 'utf8', timeout: 5000 });
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    const { camera, frames } = JSON.parse(readFileSync(join(dir, 'render.json'), 'utf8'));
    expect(camera).toBe('/obj/Tour');
    expect(frames.map(frame => frame.frame)).toEqual([0, 120, 240]);
    expect(frames.map(frame => frame.cameras[1].camera.position)).toEqual([[0, 1.7, 12], [0, 1.7, 0], [12, 1.7, 0]]);
    expect(frames.map(frame => frame.objects.find(object => object.path === '/obj/Welcome').beam.intensity)).toEqual([0, 1, 2]);
    expect(readFileSync(join(out, 'shot-0001.png')).toString('hex')).toBe(png + '00');
    expect(readFileSync(join(out, 'shot-0002.png')).toString('hex')).toBe(png + '01');
    expect(readFileSync(join(out, 'shot-0003.png')).toString('hex')).toBe(png + '02');
    expect(readdirSync(out).sort()).toEqual([
      'shot-0001.png', 'shot-0002.png', 'shot-0003.png', 'shot-draft.png',
    ]);
    expect(readFileSync(join(out, 'shot-draft.png'), 'utf8')).toBe('unrelated');

    writeFileSync(scene, readFileSync(scene, 'utf8').replace('$F / 120', '1 / (1 - $F)'));
    const failedOut = join(dir, 'failed-shots');
    mkdirSync(failedOut);
    const failed = spawnSync(process.execPath, [
      cli, 'render', scene, '--frames', '0-1', '--out', failedOut, '--browser', browser,
    ], { encoding: 'utf8', timeout: 5000 });
    expect(failed.status).toBe(1);
    expect(failed.stderr).toContain('[non-finite]');
    expect(failed.stdout).toBe('');
    expect(readdirSync(failedOut)).toEqual([]);
    expect(readFileSync(join(out, 'shot-0003.png')).toString('hex')).toBe(png + '02');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
