#!/bin/bash
# EusView の Android 版をビルドして USB でつないだ Android 端末に書き込み, 起動する
#   eusview/ubuntu/flash-android.sh [--release] [--no-build] [--no-run] [--uninstall] [-s <シリアル>] [-- <am start の追加の引数>]
#   --release   リリース版 (速い, debug の鍵で署名)       --no-build  ビルドしない (前の APK を入れる)
#   --no-run    入れるだけで起動しない                    -s          端末が複数のとき (adb devices のシリアル)
#   --uninstall 先に端末のものを消す (Mac で入れたもの = 別の debug の鍵で署名されたものがあるとき. 端末の設定・files/ も消える)
#   例: flash-android.sh -- --es open khr20h2
# 端末: 設定 → デバイス情報 → ビルド番号を 7 回タップ → 開発者向けオプション → USB デバッグをオン.
#       初めてつなぐと端末に「USB デバッグを許可しますか?」が出るので許可する.
set -e
D="$(cd "$(dirname "$0")" && pwd)"
source "$D/env.sh"
VARIANT=debug; BUILD=1; RUN=1; EXTRA=()
while [ $# -gt 0 ]; do
  case "$1" in
    --release) VARIANT=release ;;
    --no-build) BUILD=0 ;;
    --no-run) RUN=0 ;;
    --uninstall) UNINSTALL=1 ;;
    -s) export ANDROID_SERIAL="$2"; shift ;;
    --) shift; EXTRA=("$@"); break ;;
    *) sed -n '2,10p' "$0"; exit 1 ;;
  esac
  shift
done
[ -x "$ANDROID_HOME/platform-tools/adb" ] || { echo "Android SDK がない: 先に $D/setup-android-sdk.sh"; exit 1; }

cd "$D/../android"
[ -f local.properties ] || echo "sdk.dir=$ANDROID_HOME" > local.properties
if [ $BUILD = 1 ]; then
  if [ $VARIANT = release ]; then ./gradlew assembleRelease; else ./gradlew assembleDebug; fi
fi
APK=app/build/outputs/apk/$VARIANT/app-$VARIANT.apk
[ -f "$APK" ] || { echo "$APK がない"; exit 1; }

# apt の古い adb のサーバが動いていると版が合わないので, SDK の adb で立ち上げ直す
adb version | head -1
adb start-server >/dev/null 2>&1 || { adb kill-server; adb start-server; }
adb devices -l
N=$(adb devices | awk 'NR>1 && $2=="device"' | wc -l)
if [ -z "$ANDROID_SERIAL" ] && [ "$N" != 1 ]; then
  adb devices | grep -q 'no permissions' && echo "no permissions: $D/setup-android-sdk.sh --udev でつなぎ直す"
  adb devices | grep -q unauthorized && echo "unauthorized: 端末の「USB デバッグを許可」を押す"
  echo "使える端末が $N 台 (1 台だけつなぐか -s <シリアル>)"; exit 1
fi
if [ "$UNINSTALL" = 1 ]; then echo "== adb uninstall jp.jsk.eusview"; adb uninstall jp.jsk.eusview || true; fi
echo "== adb install -r $APK  (初回は端末に Google Play プロテクトの確認が出ることがある)"
if ! OUT=$(adb install -r "$APK" 2>&1); then
  echo "$OUT"
  echo "$OUT" | grep -q INSTALL_FAILED_UPDATE_INCOMPATIBLE && \
    echo "端末のものは別の PC (Mac など) の debug の鍵で署名されている: --uninstall を付けて入れ直す (端末の設定・files/ は消える)"
  exit 1
fi
echo "$OUT"
if [ $RUN = 1 ]; then
  # 入れた直後に前の画面が残っていると起動の引数 (--es open ...) が効かないので -S (止めてから起動) で
  adb shell am start -S -W -n jp.jsk.eusview/.MainActivity "${EXTRA[@]}"
fi
