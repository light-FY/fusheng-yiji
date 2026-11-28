#!/usr/bin/env bash
# 把 app/src/main/assets/web 同步到各平台工程
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/app/src/main/assets/web"

for t in \
  "$ROOT/platforms/harmony/entry/src/main/resources/rawfile/web" \
  "$ROOT/platforms/ios/Resources/web"
do
  rm -rf "$t"
  mkdir -p "$(dirname "$t")"
  cp -R "$SRC" "$t"
  echo "synced $(find "$t" -type f | wc -l | tr -d ' ') files -> ${t#$ROOT/}"
done
