#!/bin/sh
# Builds src/superlumi/wasm/slumic.wasm: the firmware's SuperLumi compiler (lib/python/qmk/superlumi), compiled to
# WebAssembly by py2wasm (Nuitka with a WASI CPython). The Scripts page uses it when it's there.
#
# Usage: scripts/build_compiler.sh [path/to/pqmk_firmware]
#
# Needs Python 3.11, the only version py2wasm supports (set PYTHON311 if it isn't python3.11 on the PATH). The first
# run installs py2wasm in node_modules/.cache/py2wasm and downloads the WASI SDK (75 MB) into it. The firmware tree
# is only read.
set -eu

app=$(cd "$(dirname "$0")/.." && pwd)
firmware=$(cd "${1:-$app/../pqmk_firmware}" && pwd)
here=$app/scripts/superlumi-wasm
venv=$app/node_modules/.cache/py2wasm
out=$app/src/superlumi/wasm/slumic.wasm

if [ ! -x "$venv/bin/py2wasm" ]; then
  "${PYTHON311:-python3.11}" -m venv "$venv"
  "$venv/bin/pip" install --quiet py2wasm==2.6.3
fi

site=$("$venv/bin/python" -c 'import sysconfig; print(sysconfig.get_paths()["purelib"])')
build=$(mktemp -d)
trap 'rm -rf "$build"' EXIT

PYTHONHASHSEED=0 PYTHONPATH="$site:$firmware/lib/python" \
  "$venv/bin/python" -S -X frozen_modules=off "$here/py2wasm_build.py" "$here/slumic.py" -o "$build/slumic.wasm"

mkdir -p "$(dirname "$out")"
python3 "$here/strip_wasm.py" "$build/slumic.wasm" "$out"
echo "Wrote $out ($(wc -c < "$out") bytes)"
