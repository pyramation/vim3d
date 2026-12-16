import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

import * as cjs from '../dist/index.js';

test('both builds export the package name', () => {
  expect(cjs.name).toBe('@vim3d/buildings');
  const name = execFileSync(process.execPath, ['--input-type=module', '--eval',
    'import { name } from "./esm/index.js"; process.stdout.write(name);',
  ], { cwd: join(__dirname, '../dist'), encoding: 'utf8' });
  expect(name).toBe('@vim3d/buildings');
});
