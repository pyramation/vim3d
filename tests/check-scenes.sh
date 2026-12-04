#!/bin/sh
# Check every bundled scene with `vim3d --check`, from the repository root.
# These name assets that were never in the repository, so they are left out:
#   bscene, demoday2 (objects/buildings/, images/tex/), lightsScene (objects/terrain.obj)
set -u
cd "$(dirname "$0")/.."
mkdir -p out   # record-demo records into out/
failed=0
for scene in scenes/*; do
    case "$(basename "$scene")" in
        bscene|demoday2|lightsScene) echo "skip   $scene (assets not in the repository)"; continue ;;
    esac
    if ./src/vim3d --check "$scene"; then :; else failed=1; fi
done
python3 tests/scene-reader.py || failed=1
exit $failed
