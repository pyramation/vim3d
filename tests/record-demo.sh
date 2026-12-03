#!/bin/sh
# Record scenes/record-demo (101 frames at 320x240) and check what was written.
# Needs a screen: on Linux with none, run it under xvfb-run.
set -eu
cd "$(dirname "$0")/.."
rm -rf out && mkdir out
./src/vim3d scenes/record-demo
count=$(ls out | grep -c '^frame[0-9]\{6\}\.ppm$')
[ "$count" = 101 ] || { echo "expected 101 frames, found $count"; exit 1; }
for f in out/frame000000.ppm out/frame000100.ppm; do
    size=$(head -c 20 "$f" | sed -n 2p)
    [ "$size" = "320 240" ] || { echo "$f is '$size', not 320 240"; exit 1; }
done
cmp -s out/frame000000.ppm out/frame000100.ppm && { echo "the first and last frames are the same: nothing moved"; exit 1; }
echo "recorded 101 frames at 320x240, and the ball moved"
