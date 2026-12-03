#!/usr/bin/env bash
# Android 客户端的一键脚本：构建 / 装机 / 冒烟取证。
#
# 为什么要有它：装机与取证是三条固定命令，手敲容易漏（尤其 sync-page.sh 那一步）。
#
# 用法：
#   bash native/dev/android.sh build      # 同步页面 + 编译 debug APK
#   bash native/dev/android.sh install    # 装机并启动
#   bash native/dev/android.sh smoke      # L3 取证：看快照有没有落盘
#   bash native/dev/android.sh all        # build + install
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
ANDROID="$ROOT/native/android"
PKG="com.xiren.worklife"
APK="$ANDROID/app/build/outputs/apk/debug/app-debug.apk"
ADB="${LOCALAPPDATA:-$HOME/AppData/Local}/Android/Sdk/platform-tools/adb.exe"
JAVA_HOME_LOCAL="$ROOT/.toolchain/jdk-17.0.21+9"

export JAVA_HOME="${JAVA_HOME:-$JAVA_HOME_LOCAL}"

need_device() {
  if ! "$ADB" devices | grep -q "device$"; then
    echo "✗ 没有检测到设备。先在手机上开「开发者选项 → USB 调试」，连上后授权。"
    echo "  当前："
    "$ADB" devices
    exit 1
  fi
}

case "${1:-all}" in
  build)
    bash "$ROOT/native/sync-page.sh"
    ( cd "$ANDROID" && ./gradlew :app:assembleDebug )
    echo "✓ APK：$APK"
    ls -lh "$APK" | awk '{print "  " $5}'
    ;;
  install)
    need_device
    [ -f "$APK" ] || { echo "✗ 还没有 APK，先跑 build"; exit 1; }
    "$ADB" install -r "$APK"
    "$ADB" shell am start -n "$PKG/.MainActivity"
    echo "✓ 已启动。回到桌面长按 → 窗口小工具 → 来点秩序"
    ;;
  smoke)
    need_device
    echo "=== L2 页面 console（Ctrl+C 退出）==="
    timeout 8 "$ADB" logcat -d -s WB.Web 2>/dev/null | tail -20 || true
    echo
    echo "=== L3 快照落盘 ==="
    "$ADB" shell run-as "$PKG" cat "/data/data/$PKG/shared_prefs/wb_widget.xml" 2>&1 | head -20
    ;;
  all)
    "$0" build
    "$0" install
    ;;
  *)
    echo "用法：$0 {build|install|smoke|all}"
    exit 1
    ;;
esac
