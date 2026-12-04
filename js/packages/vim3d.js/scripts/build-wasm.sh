#!/bin/sh
# Runs the Emscripten build with em++ when emsdk is active, otherwise in the pinned emsdk image.
set -e
cd "$(dirname "$0")/.."
EMSDK_IMAGE="${EMSDK_IMAGE:-emscripten/emsdk:6.0.3}"
if command -v em++ >/dev/null 2>&1; then
  exec emmake make build -j"$(nproc 2>/dev/null || echo 4)"
fi
ROOT="$(cd ../../.. && pwd)"
exec docker run --rm -v "$ROOT":/src -w /src/js/packages/vim3d.js -u "$(id -u):$(id -g)" "$EMSDK_IMAGE" \
  sh -c 'emmake make build -j"$(nproc)"'
