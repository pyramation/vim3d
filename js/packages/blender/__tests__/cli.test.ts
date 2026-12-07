import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

test('reports a missing imported scene at its import statement', () => {
  const directory = mkdtempSync(join(tmpdir(), 'vim3d-blender-'));
  try {
    const scene = join(directory, 'main.vim3d');
    writeFileSync(scene, '# scene\nimport absent.vim3d as hall');
    const cli = resolve(__dirname, '../dist/cli.js');
    const result = spawnSync(process.execPath, [cli, scene, '-o', join(directory, 'out.png')], { encoding: 'utf8' });
    expect(result).toMatchObject({ status: 1, stdout: '' });
    expect(result.stderr).toContain(scene + ':2: missing-import:');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
