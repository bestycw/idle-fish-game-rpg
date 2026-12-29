#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
REMOTE_URL="$(git -C "$ROOT_DIR" remote get-url origin)"
DIST_DIR="$ROOT_DIR/packages/web/dist"

echo "1/3 构建前端生产静态包..."
npm run build --prefix "$ROOT_DIR/packages/web"

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

echo "2/3 打包 gh-pages 静态发布目录..."
cp -R "$DIST_DIR"/. "$TMP_DIR"/
touch "$TMP_DIR/.nojekyll"
cp "$TMP_DIR/index.html" "$TMP_DIR/404.html"

echo "3/3 推送至 $REMOTE_URL (gh-pages 分支，不改动当前开发分支)..."
git -C "$TMP_DIR" init -b gh-pages >/dev/null
git -C "$TMP_DIR" add -A
git -C "$TMP_DIR" commit -m "deploy: update web static build" >/dev/null
git -C "$TMP_DIR" remote add origin "$REMOTE_URL"
git -C "$TMP_DIR" push --force origin gh-pages

echo "✓ 已成功推送至 gh-pages！"
