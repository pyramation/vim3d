#!/bin/sh
# Record and export every standalone scene with two vim3d binaries, and require
# byte-identical frames (PPM) and identical exports:
#   tests/regression.sh BEFORE AFTER [WORKDIR]
# Run from anywhere; scenes are run from the repository root, as their paths expect.
set -u
before=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
after=$(cd "$(dirname "$2")" && pwd)/$(basename "$2")
cd "$(dirname "$0")/.."
work=${3:-out/regression}
rm -rf "$work" && mkdir -p "$work"
frames=5
scenes=""
for s in scenes/*; do
    case "$(basename "$s")" in bscene|demoday2|lightsScene) continue ;; esac
    scenes="$scenes $s"
done
scenes="$scenes tests/regression/stage.vim3d"
failed=0
for s in $scenes; do
    name=$(basename "$s")
    for which in before after; do
        bin=$before; [ $which = after ] && bin=$after
        dir="$work/$which/$name"
        mkdir -p "$dir/frames"
        grep -vE '^[[:space:]]*(record|export|quit|q)([[:space:]]|$)' "$s" > "$dir/scene"
        (cat "$dir/scene"; echo; echo "record $dir/frames $frames 160 120") > "$dir/record.vim3d"
        (cat "$dir/scene"; echo; echo "export $dir/export.json $frames quit") > "$dir/export.vim3d"
        "$bin" "$dir/record.vim3d" > "$dir/record.log" 2>&1
        "$bin" --no-window "$dir/export.vim3d" > "$dir/export.log" 2>&1
    done
    b="$work/before/$name"; a="$work/after/$name"
    n=$(ls "$b/frames" | wc -l | tr -d ' ')
    if [ "$n" != "$frames" ]; then echo "FAIL $name: the before binary recorded $n frames"; failed=1; continue; fi
    same=yes
    for f in $(ls "$b/frames"); do cmp -s "$b/frames/$f" "$a/frames/$f" || { echo "FAIL $name: $f differs"; same=no; }; done
    cmp -s "$b/export.json" "$a/export.json" || { echo "FAIL $name: the export differs"; same=no; }
    [ $same = yes ] && echo "same $name" || failed=1
done
exit $failed
