import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

test('reports scene diagnostics instead of serving', () => {
  const path = join(directory, 'broken.vim3d');
  writeFileSync(path, 'vim3d 2\nfrobnicate\n');
  const result = spawnSync(process.execPath, [cli, 'view', path, '--no-open'], { encoding: 'utf8', timeout: 10_000 });
  expect(result).toMatchObject({ status: 1, stdout: '' });
  expect(result.stderr).toContain('broken.vim3d:2:');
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
