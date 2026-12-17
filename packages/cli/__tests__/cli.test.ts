import { spawnSync } from 'node:child_process';
import { chmodSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const fixtures = resolve(__dirname, '../../../conformance/v2');
const cli = resolve(__dirname, '../dist/cli.js');

function run(command: string, scene: string, ...args: string[]) {
  return spawnSync(process.execPath, [cli, command, join(fixtures, 'cases', scene + '.vim3d'), ...args], {
    cwd: __dirname, encoding: 'utf8',
  });
}

function expected(scene: string) {
  return JSON.parse(readFileSync(join(fixtures, 'expected', scene + '.json'), 'utf8'));
}

test('checks a scene with an include', () => {
  expect(run('check', 'events')).toMatchObject({ status: 0, stdout: '', stderr: '' });
});

test('loads nested imports relative to their declaring files and reports missing imports', () => {
  const directory = mkdtempSync(join(tmpdir(), 'vim3d-cli-'));
  try {
    const scene = join(directory, 'main.vim3d');
    const wing = join(directory, 'parts', 'wing.vim3d');
    const leaf = join(directory, 'roof.vim3d');
    mkdirSync(join(directory, 'parts'));
    writeFileSync(scene, 'import parts/wing.vim3d as west\nm 5 0 0');
    writeFileSync(wing, 'import ../roof.vim3d as hall');
    writeFileSync(leaf, 'add cube\nname roof\nat 2 s roof\nat 2 m 4 0 0');
    const evaluate = spawnSync(process.execPath, [cli, 'eval', scene, '--frame', '2'], { encoding: 'utf8', cwd: __dirname });
    expect(evaluate).toMatchObject({ status: 0, stderr: '' });
    expect(JSON.parse(evaluate.stdout).objects.find(object => object.path === '/obj/west/hall/roof').worldMatrix[12]).toBe(9);

    rmSync(leaf);
    const result = spawnSync(process.execPath, [cli, 'check', scene], { encoding: 'utf8' });
    expect(result).toMatchObject({ status: 1, stdout: '' });
    expect(result.stderr).toContain(wing + ':1: [missing-import]');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('--use adds a project\'s own asset package to check, eval and render', () => {
  const own = resolve(__dirname, '../../../starter/own'), scene = join(own, 'crates.vim3d'), module = join(own, 'crates.mjs');
  const check = (...args: string[]) => spawnSync(process.execPath, [cli, 'check', scene, ...args], { encoding: 'utf8' });
  // Without it the node is not known; with it the scene compiles, and a setting out of range is the package's own error.
  expect(check()).toMatchObject({ status: 1 });
  expect(check().stderr).toContain('[unknown-extension-type] Unknown node type in /geo: geo:crate');
  expect(check('--use', module)).toMatchObject({ status: 0, stderr: '' });
  const evaluated = spawnSync(process.execPath, [cli, 'eval', scene, '--use', module, '--frame', '0'], { encoding: 'utf8', maxBuffer: 1 << 28 });
  expect(evaluated.status).toBe(0);
  expect(evaluated.stdout).toContain('"positions"');
  const directory = mkdtempSync(join(tmpdir(), 'vim3d-use-'));
  try {
    const bad = join(directory, 'bad.mjs'), far = join(directory, 'far.vim3d'), none = join(directory, 'none.mjs');
    writeFileSync(far, 'vim3d 2\nnode /geo/c geo:crate\nset size 9\n');
    expect(spawnSync(process.execPath, [cli, 'eval', far, '--use', module, '--frame', '0'], { encoding: 'utf8' }).stderr).toContain('[invalid-crate] /geo/c: size must be');
    // Two packages are laid one over the other, in the order given.
    writeFileSync(bad, 'export default (base, { kit }) => kit.withNodes(base, [{ type: "geo:crate", inputs: [], outputs: [], evaluate: () => ({}) }]);');
    expect(check('--use', module, '--use', bad).stderr).toContain('Duplicate node type: geo:crate');
    writeFileSync(none, 'export const crates = 1;');
    expect(check('--use', none).stderr).toContain('a package for --use must export a default function (base, tools) => contexts');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('checks a root scene that starts with a UTF-8 BOM', () => {
  const directory = mkdtempSync(join(tmpdir(), 'vim3d-cli-'));
  try {
    const path = join(directory, 'bom.vim3d');
    writeFileSync(path, '\uFEFFadd null\n');
    expect(spawnSync(process.execPath, [cli, 'check', path], { encoding: 'utf8' }))
      .toMatchObject({ status: 0, stdout: '', stderr: '' });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test.each(['ambiguous', 'missing', 'constraint-cycle'])('prints check diagnostics for %s', scene => {
  const { diagnostics } = expected(scene);
  const result = run('check', scene);
  expect(result).toMatchObject({ status: 1, stdout: '' });
  for (const { source, code, message } of diagnostics) {
    expect(result.stderr).toContain(`${source.file}:${source.line}: [${code}] ${message}`);
  }
});

test('evaluates one frame to stdout', () => {
  const { frame, objects } = expected('events').frames[2];
  const result = run('eval', 'events', '--frame', String(frame));
  expect(result).toMatchObject({ status: 0, stderr: '' });
  const snapshot = JSON.parse(result.stdout);
  expect(snapshot.frame).toBe(frame);
  for (const [path, object] of Object.entries(objects)) {
    expect(snapshot.objects.find(candidate => candidate.path === path)).toMatchObject(object);
  }
});

test('writes a frame range to stdout as one JSON array', () => {
  const range = run('eval', 'events', '--frames', '2:3');
  expect(range).toMatchObject({ status: 0, stderr: '' });
  const snapshots = [2, 3].map(frame => JSON.parse(run('eval', 'events', '--frame', String(frame)).stdout));
  expect(range.stdout).toBe(JSON.stringify(snapshots, null, 2) + '\n');
});

test('preserves Unicode separators in names when indenting a frame range', () => {
  const directory = mkdtempSync(join(tmpdir(), 'vim3d-cli-'));
  try {
    const name = 'line\u2028separator\u2029paragraph';
    const scene = join(directory, 'unicode.vim3d');
    writeFileSync(scene, `add null\nname "${name}"\n`);

    const single = spawnSync(process.execPath, [cli, 'eval', scene, '--frame', '0'], { encoding: 'utf8' });
    const range = spawnSync(process.execPath, [cli, 'eval', scene, '--frames', '0:0'], { encoding: 'utf8' });
    expect(single).toMatchObject({ status: 0, stderr: '' });
    expect(range).toMatchObject({ status: 0, stderr: '' });
    const snapshot = JSON.parse(single.stdout);
    expect(snapshot.objects).toContainEqual(expect.objectContaining({ path: `/obj/${name}` }));
    expect(range.stdout).toBe(JSON.stringify([snapshot], null, 2) + '\n');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('evaluates an inclusive frame range with channel assets and writes JSON to a file', () => {
  const { options, frames } = expected('channels');
  const directory = mkdtempSync(join(tmpdir(), 'vim3d-cli-'));
  try {
    const file = join(directory, 'frames.json');
    writeFileSync(file, 'previous output');
    const result = run('eval', 'channels', '--frames', '0:3', '--fps', String(options.fps),
      '--frame-count', String(options.frameCount), '--output', file);
    expect(result).toMatchObject({ status: 0, stdout: '', stderr: '' });
    const snapshots = JSON.parse(readFileSync(file, 'utf8'));
    expect(snapshots).toHaveLength(frames.length);
    frames.forEach(({ frame, time, channels, objects }, i) => {
      const snapshot = snapshots[i];
      expect(snapshot).toMatchObject({ frame, time, channels });
      for (const [path, object] of Object.entries(objects)) {
        expect(snapshot.objects.find(candidate => candidate.path === path)).toMatchObject(object);
      }
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('keeps an existing output file when a later frame fails to evaluate', () => {
  const directory = mkdtempSync(join(tmpdir(), 'vim3d-cli-'));
  try {
    const scene = join(directory, 'failure.vim3d');
    const file = join(directory, 'frames.json');
    writeFileSync(scene, 'add null\nexpr /obj/null1/tx "1/($F-1)"\n');
    writeFileSync(file, 'previous output');

    const result = spawnSync(process.execPath, [cli, 'eval', scene, '--frames', '0:1', '-o', file], { encoding: 'utf8' });
    expect(result).toMatchObject({ status: 1, stdout: '' });
    expect(result.stderr).toContain('Expression value');
    expect(readFileSync(file, 'utf8')).toBe('previous output');
    expect(readdirSync(directory).sort()).toEqual(['failure.vim3d', 'frames.json']);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

const posixTest = process.platform === 'win32' ? test.skip : test;
posixTest('writes range output through a symlink without changing the target mode', () => {
  const directory = mkdtempSync(join(tmpdir(), 'vim3d-cli-'));
  try {
    const target = join(directory, 'frames.json');
    const link = join(directory, 'output.json');
    writeFileSync(target, 'previous output');
    chmodSync(target, 0o640);
    symlinkSync(target, link);

    const result = run('eval', 'events', '--frames', '2:3', '-o', link);
    expect(result).toMatchObject({ status: 0, stdout: '', stderr: '' });
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    expect(statSync(target).mode & 0o777).toBe(0o640);
    expect(JSON.parse(readFileSync(target, 'utf8')).map(({ frame }) => frame)).toEqual([2, 3]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('does not emit partial JSON when a frame is outside the clip', () => {
  const result = run('eval', 'events', '--frames', '0:2', '--frame-count', '2');
  expect(result).toMatchObject({ status: 1, stdout: '' });
  expect(result.stderr).toContain('[invalid-frame]');
});
