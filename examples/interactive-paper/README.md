# Interactive paper: one value, three views

A slider sends `a` through an FBP graph boundary from the JS controls to the
web paper. Two `latex2js:Tex` blocks show an equation and a PSTricks plot, and
an authored `scene:orbit` block uses the same value as its frame. Try **2** and
**8**: the equation changes, and the parabola's vertex and cube move from left
to right.

This is a standalone, local-only Vite app. Installing or building Vim3D's
`js/` workspace does not install or build this example.

## Run locally

Use Node.js 24+ and the pnpm version declared in each workspace. From the
directory containing your Vim3D checkout with this example, clone the other
workspaces if needed. Blocks must include its
[wildcard registry support](https://github.com/constructive-io/blocks/pull/81),
and LaTeX2JS must include its
[TeX block registry](https://github.com/Mathapedia/LaTeX2JS/pull/46).

```sh
git clone git@github.com:constructive-io/blocks.git
git clone git@github.com:Mathapedia/LaTeX2JS.git

packs="$(mktemp -d)"
(cd blocks && pnpm install --frozen-lockfile && pnpm --filter blocks-renderer... build &&
  cd packages/blocks-renderer && pnpm --config.ignore-scripts=true pack --pack-destination "$packs")
(cd LaTeX2JS && pnpm install --frozen-lockfile && pnpm --filter latex2react... build &&
  for package in utils latex2js react; do
    (cd "packages/$package" && pnpm --config.ignore-scripts=true pack --pack-destination "$packs") || exit
  done)
(cd vim3d/js && pnpm install --frozen-lockfile && pnpm --filter @vim3d/react... build &&
  for package in vim3d-parser core threejs react; do
    (cd "packages/$package" && pnpm --config.ignore-scripts=true pack --pack-destination "$packs") || exit
  done)
```

Until FBP 2.0 is on npm, pack the
[type-rule PR](https://github.com/constructive-io/fbp/pull/20) as well:

```sh
git clone git@github.com:constructive-io/fbp.git
(cd fbp && git fetch origin refs/pull/20/head && git switch --detach FETCH_HEAD &&
  pnpm install --frozen-lockfile &&
  (cd packages/spec && npm pkg set version=2.0.0) &&
  (cd packages/evaluator && npm pkg set version=2.0.0) &&
  pnpm --filter @fbp/evaluator... build &&
  for package in tree spec evaluator; do
    (cd "packages/$package" && pnpm --config.ignore-scripts=true pack --pack-destination "$packs") || exit
  done)
```

Install the tarballs into the example and start the local server:

```sh
cd vim3d/examples/interactive-paper
npm install --no-save --no-package-lock "$packs"/*.tgz
npm run dev
```

Open <http://127.0.0.1:5173> in a WebGL-capable browser. The TeX renderer
loads MathJax from its CDN.
