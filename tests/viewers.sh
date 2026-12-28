#!/bin/sh
# Optional Linux integration tests. All scenes use the same real SDL input queue.
set -eu
cd "$(dirname "$0")/.."
for scene in matter_live matter_studio matter_custom luna_studio
do
    echo "== $scene =="
    demo/build_matter_live.sh --test "demo/$scene.zag"
done
