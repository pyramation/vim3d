# @vim3d/parser

A Peggy-based parser for [Vim3D](https://github.com/pyramation/vim3d) scene files. It splits lines into words, expands versioned scenes with `include`, `repeat`, and `define`, and checks command syntax without loading geometry or rendering.

```ts
import { check, expand, formatCheck } from '@vim3d/parser';

const files = new Map([
  ['main.vim3d', new TextEncoder().encode('vim3d 2\ninclude part.vim3d\n')],
  ['part.vim3d', new TextEncoder().encode('add cube\nname box\n')],
]);
const options = { readFile: (path: string) => files.get(path) ?? null };

const { lines, problems } = expand('main.vim3d', options);
const { stdout, stderr, exitCode } = formatCheck('main.vim3d', check('main.vim3d', options));
```

`words(line)` lexes one line. `expand(path, options)` returns words and diagnostics with their original file and line numbers. Words are byte strings (one code unit per byte), not decoded UTF-8. `check(path, options)` adds syntax diagnostics; it does not execute commands, including `load`, or check names, assets, or the current object. `formatExpand(result)` and `formatCheck(path, problems)` return the native-style stdout, stderr, and exit code. `commandTable` and `findCommand(word)` expose the command names, aliases, signatures, and current-object requirements.

The main entry has no filesystem dependency. Preload files in the browser, then pass a synchronous `readFile` that returns bytes or `null` for a missing file. Paths, like words, are byte strings; for non-ASCII Node.js paths, use `Buffer.from(path, 'utf8').toString('latin1')`. For local files in Node.js, import `expand` or `check` from `@vim3d/parser/node` to use the filesystem reader by default.

The build generates typed CommonJS and ES module parsers from [`src/grammar/vim3d.peggy`](src/grammar/vim3d.peggy). Peggy is a build-time dependency only. From the repository root, run `pnpm --filter @vim3d/parser build` followed by `pnpm --filter @vim3d/parser test` to check layers 1–3 against the language's conformance fixtures. To regenerate the command table after a change to `docs/commands.md`, run `pnpm --filter @vim3d/parser commands`.
