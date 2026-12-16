#!/bin/sh
# The docs agree with the command table:
#   - docs/commands.md ends with exactly what `vim3d --commands` prints;
#   - packages/threejs/src/command-table.ts ends with exactly what `vim3d --commands-json` prints;
#   - every core command, and every alias, is named in docs/LEGACY-SPEC.md;
#   - every command docs/LEGACY-SPEC.md §11 lists as outside the format is one vim3d knows.
set -u
cd "$(dirname "$0")/../.."
failed=0
table=$(./cpp/src/vim3d --commands)
lines=$(printf '%s\n' "$table" | wc -l | tr -d ' ')
if [ "$(tail -n "$lines" docs/commands.md)" != "$table" ]; then
    echo "docs/commands.md is out of date: regenerate its table with ./cpp/src/vim3d --commands"
    failed=1
fi
if [ "$(sed '1,/=$/d' packages/threejs/src/command-table.ts)" != "$(./cpp/src/vim3d --commands-json)" ]; then
    echo "packages/threejs/src/command-table.ts is out of date: regenerate its table with ./cpp/src/vim3d --commands-json"
    failed=1
fi
core=$(printf '%s\n' "$table" | grep '^| `' | sed -E 's/^\| `([^`]+)` \| ([^|]*)\|.*/\1 \2/' | tr -d '`,')
for name in $core; do
    grep -q "\`$name[\` ]" docs/LEGACY-SPEC.md || { echo "docs/LEGACY-SPEC.md never names \`$name\`"; failed=1; }
done
others=$(sed -n '/^## 11\./,/^## 12\./p' docs/LEGACY-SPEC.md | grep -o '`[A-Za-z0-9]*`' | tr -d '`' | sort -u)
known=$(printf '%s\n' "$table" | tail -1)
for name in $others; do
    case "$known $core" in *"$name"*) ;; *) echo "docs/LEGACY-SPEC.md §11 names \`$name\`, which vim3d does not know"; failed=1 ;; esac
done
[ $failed = 0 ] && echo "the docs agree with the command table"
exit $failed
