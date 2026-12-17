#!/bin/sh
# Export scenes/constructive.vim3d with --no-window: no window, no OpenGL, no screen needed.
set -eu
cd "$(dirname "$0")/.."
rm -rf out && mkdir out
(cat scenes/constructive.vim3d; echo "export out/mark.json 3 quit") > out/run.vim3d
./src/vim3d --no-window out/run.vim3d
python3 - <<'PY'
import json
d = json.load(open("out/mark.json"))
meshes = [n for n in d["nodes"] if n.get("mesh")]
assert d["frames"] == 3 and len(d["samples"]) == 3, d["frames"]
assert len(meshes) == 6, len(meshes)
print("exported 3 frames of 6 cubes with no window")
PY
