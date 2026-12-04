#!/bin/sh
# The scene format's conformance suite, with exact fallbacks for known native differences.
#   conformance/run.sh [BIN]           compare BIN's output (default src/vim3d) with conformance/expected
#   conformance/run.sh [BIN] --update  write output except for cases with native fallbacks
# For each scene there are up to three files, as grammar.md says:
#   NAME.expand  `vim3d --expand`: the lines that run, after include, repeat and define
#   NAME.check   `vim3d --check`: the problems strict mode finds
#   NAME.json    `export … 3 quit`: what is drawn, frame by frame (numbers compared to 1e-6)
set -u
root=$(cd "$(dirname "$0")/.." && pwd)
bin=${1:-$root/src/vim3d}
case "$bin" in /*) ;; *) bin=$(pwd)/$bin ;; esac
[ -x "$bin" ] || { echo "$bin: no vim3d binary (make -C src)" >&2; exit 2; }
update=no; [ "${2:-}" = "--update" ] && update=yes
expected=$root/conformance/expected
legacy=$root/conformance/native-legacy
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
got=$work/got
tmp=$work/tmp
mkdir -p "$got" "$tmp"

# OUTFILE MODE SCENE, run from the current folder: stdout, then stderr and the exit status
run() {
    "$bin" "$2" "$3" > "$tmp/out" 2> "$tmp/err"
    status=$?
    { cat "$tmp/out"; echo "--- stderr"; cat "$tmp/err"; echo "--- exit $status"; } > "$1"
}

# SCENE NAME: export 3 frames of SCENE, from the current folder
export3() {
    grep -vE '^[[:space:]]*(record|export|quit|q)([[:space:]]|$)' "$1" > "$tmp/scene.vim3d"
    printf '\nexport %s 3 quit\n' "$tmp/$2.json" >> "$tmp/scene.vim3d"
    cp "$tmp/scene.vim3d" "./.conformance-$2.vim3d"
    "$bin" --no-window "./.conformance-$2.vim3d" > /dev/null 2>&1
    rm -f "./.conformance-$2.vim3d"
    [ -f "$tmp/$2.json" ] || { echo "$1: no export was written" >&2; exit 2; }
}

mkdir -p "$got/cases"
cd "$root/conformance/cases"
for s in *.vim3d; do
    n=${s%.vim3d}
    run "$got/cases/$n.expand" --expand "$s"
    run "$got/cases/$n.check" --check "$s"
done
export3 motion.vim3d motion && mv "$tmp/motion.json" "$got/cases/motion.json"

# the bundled scenes, run from the repository root as their paths expect
mkdir -p "$got/scenes"
cd "$root"
mkdir -p out   # record-demo records into out/, as tests/check-scenes.sh makes it
for s in scenes/*; do
    n=$(basename "$s"); n=${n%.vim3d}
    case "$n" in bscene|demoday2|lightsScene) continue ;; esac   # their assets are not in the repository
    run "$got/scenes/$n.expand" --expand "$s"
    run "$got/scenes/$n.check" --check "$s"
done
for n in constructive constructive-v2 lookat; do
    s=scenes/$n; [ -f "$s" ] || s=$s.vim3d
    export3 "$s" "$n" && mv "$tmp/$n.json" "$got/scenes/$n.json"
done

if [ $update = yes ]; then
    for fixture in "$legacy"/cases/* "$legacy"/scenes/*; do
        [ -f "$fixture" ] || continue
        name=${fixture#"$legacy"/}
        cp "$expected/$name" "$got/$name" || exit 2
    done
    rm -rf "$expected" && mkdir -p "$expected" && cp -R "$got/cases" "$got/scenes" "$expected/"
    echo "wrote $(find "$expected" -type f | wc -l | tr -d ' ') files to conformance/expected"
    exit 0
fi
python3 "$root/conformance/compare.py" "$expected" "$got" "$legacy"
