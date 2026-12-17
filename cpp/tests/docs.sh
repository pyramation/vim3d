#!/bin/sh
# The command table snapshots agree with the generated output.
set -u
cd "$(dirname "$0")/../.."
failed=0
table=$(./cpp/src/vim3d --commands)
if [ "$(cat conformance/command-table.txt)" != "$table" ]; then
    echo "conformance/command-table.txt is out of date: regenerate it with ./cpp/src/vim3d --commands"
    failed=1
fi
if [ "$(sed '1,/=$/d' packages/threejs/src/command-table.ts)" != "$(./cpp/src/vim3d --commands-json)" ]; then
    echo "packages/threejs/src/command-table.ts is out of date: regenerate its table with ./cpp/src/vim3d --commands-json"
    failed=1
fi
[ $failed = 0 ] && echo "the snapshots agree with the command table"
exit $failed
