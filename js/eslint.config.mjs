import base from '@constructive-io/eslint-config';

export default [
  ...base,
  { ignores: ['packages/vim3d-parser/src/command-table.ts'] },
];
