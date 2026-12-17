/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { babelConfig: false, tsconfig: 'tsconfig.json' }],
  },
  testMatch: ['**/__tests__/*.test.ts'],
  modulePathIgnorePatterns: ['dist/*'],
};
