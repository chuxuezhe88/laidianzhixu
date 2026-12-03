#!/usr/bin/env bash
# 把唯一产品文件同步进两端原生壳的资源目录。
#
# 为什么必须有这个脚本：
#   页面只有一份（工作生活台.html），永远不复制进仓库当第二份源码 —— 一旦仓库里
#   存了一份副本，改完页面忘了同步，就会出现「本地改了、App 里还是旧版」这种
#   最难查的问题（而且两端各有一份，错两次）。
#
# 用法：bash native/sync-page.sh      （在任意目录执行都可以）
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/工作生活台.html"

A_DIR="$ROOT/native/android/app/src/main/assets"
H_DIR="$ROOT/native/harmony/entry/src/main/resources/rawfile"

if [ ! -f "$SRC" ]; then
  echo "✗ 找不到源文件：$SRC"
  exit 1
fi

SIZE=$(wc -c < "$SRC" | tr -d ' ')
if [ "$SIZE" -lt 400000 ]; then
  echo "✗ 源文件体积异常（${SIZE} 字节），拒绝同步 —— 可能拿错了文件"
  exit 1
fi

# 页面必须还带着推送协议；否则壳永远收不到快照，而症状是「卡片一直空着」
if ! grep -q "WBWidget" "$SRC"; then
  echo "✗ 源文件里没有 WBWidget 协议（页面侧快照推送），拒绝同步"
  exit 1
fi

mkdir -p "$A_DIR" "$H_DIR"
cp "$SRC" "$A_DIR/index.html"
cp "$SRC" "$H_DIR/index.html"

echo "✓ 已同步 ${SIZE} 字节"
md5sum "$SRC" "$A_DIR/index.html" "$H_DIR/index.html"

if [ "$(md5sum < "$SRC" | cut -d' ' -f1)" != "$(md5sum < "$A_DIR/index.html" | cut -d' ' -f1)" ] ||
   [ "$(md5sum < "$SRC" | cut -d' ' -f1)" != "$(md5sum < "$H_DIR/index.html" | cut -d' ' -f1)" ]; then
  echo "✗ 三份 md5 不一致"
  exit 1
fi

echo "✓ 三份 md5 一致"
echo
echo "接下来："
echo "  Android ：Android Studio 打开 native/android，真机运行"
echo "  鸿蒙     ：DevEco Studio 打开 native/harmony，真机运行后桌面长按添加「窗口小工具」"
