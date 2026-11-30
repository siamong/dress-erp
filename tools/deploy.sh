#!/bin/bash
# 빌드 결과를 각 GitHub Pages 저장소로 올림: dist/admin → siamong/dress-admin, dist/dev → siamong/dress-dev
# (홈페이지 docs/ 는 이 저장소 main 에 커밋해서 올림)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REV="$(git -C "$ROOT" rev-parse --short HEAD)"
for T in admin dev; do
  W="$(mktemp -d)"; cp -R "$ROOT/dist/$T/." "$W/"
  git -C "$W" init -q -b main && git -C "$W" add -A
  git -C "$W" -c user.name="$(git -C "$ROOT" config user.name)" -c user.email="$(git -C "$ROOT" config user.email)" commit -q -m "deploy $T from dress-erp@$REV"
  git -C "$W" push -q -f "https://github.com/siamong/dress-$T.git" main
  rm -rf "$W"; echo "pushed dress-$T"
done
