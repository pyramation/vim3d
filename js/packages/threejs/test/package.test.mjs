import assert from 'node:assert/strict';
import { test } from 'node:test';
import cjs from '../dist/index.js';
import { name } from '../dist/esm/index.js';

test('both builds export the package name', () => {
  assert.equal(cjs.name, '@vim3d/threejs');
  assert.equal(name, '@vim3d/threejs');
});
