#!/bin/bash
# EusView の Android 版をビルドするクロス開発環境を Ubuntu (20.04 で確かめた) に作る
#   eusview/ubuntu/setup-android-sdk.sh [--udev]
#   1. JDK 17 など (apt, なければ sudo で入れる)
#   2. Android のコマンドラインツールを eusview/ubuntu/android-sdk/cmdline-tools/latest に
#   3. sdkmanager でライセンスに同意し, android/app/build.gradle.kts が使う版を入れる
#      platform-tools, platforms;android-35, build-tools;35.0.0, ndk;27.2.12479018, cmake;3.22.1 (合わせて約 2.5 GB)
#   4. (--udev) USB の Android 端末を sudo なしで使う udev の規則 /etc/udev/rules.d/51-android.rules
#   5. Gradle (8.10.2, ~/.gradle) と依存ライブラリを取ってきて, 一度ビルドしてみる
set -e
D="$(cd "$(dirname "$0")" && pwd)"
CLT_ZIP=commandlinetools-linux-11076708_latest.zip
PKGS=(platform-tools "platforms;android-35" "build-tools;35.0.0" "ndk;27.2.12479018" "cmake;3.22.1")

need=()
ls -d /usr/lib/jvm/java-17-openjdk-* >/dev/null 2>&1 || need+=(openjdk-17-jdk)
for c in curl unzip make; do command -v $c >/dev/null || need+=($c); done
if [ ${#need[@]} -gt 0 ]; then
  echo "== apt install ${need[*]}"
  sudo apt-get update && sudo apt-get install -y "${need[@]}"
fi

source "$D/env.sh"
echo "== JAVA_HOME=$JAVA_HOME  ANDROID_HOME=$ANDROID_HOME"

SDKM=$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager
if [ ! -x "$SDKM" ]; then
  echo "== Android のコマンドラインツール ($CLT_ZIP)"
  mkdir -p "$ANDROID_HOME/cmdline-tools"
  T=$(mktemp -d)
  curl -fSL -o "$T/$CLT_ZIP" "https://dl.google.com/android/repository/$CLT_ZIP"
  unzip -q "$T/$CLT_ZIP" -d "$T"
  rm -rf "$ANDROID_HOME/cmdline-tools/latest"
  mv "$T/cmdline-tools" "$ANDROID_HOME/cmdline-tools/latest"
  rm -rf "$T"
fi

echo "== sdkmanager ${PKGS[*]}"
yes | "$SDKM" --sdk_root="$ANDROID_HOME" --licenses >/dev/null || true
"$SDKM" --sdk_root="$ANDROID_HOME" "${PKGS[@]}"

if [ "$1" = "--udev" ]; then
  R=/etc/udev/rules.d/51-android.rules
  echo "== $R (Google 18d1, Samsung 04e8, Sony 0fce, Sharp 04dd)"
  printf '%s\n' 'SUBSYSTEM=="usb", ATTR{idVendor}=="18d1", MODE="0664", GROUP="plugdev"' \
    'SUBSYSTEM=="usb", ATTR{idVendor}=="04e8", MODE="0664", GROUP="plugdev"' \
    'SUBSYSTEM=="usb", ATTR{idVendor}=="0fce", MODE="0664", GROUP="plugdev"' \
    'SUBSYSTEM=="usb", ATTR{idVendor}=="04dd", MODE="0664", GROUP="plugdev"' | sudo tee $R >/dev/null
  sudo udevadm control --reload-rules && sudo udevadm trigger
  id -nG | grep -qw plugdev || { sudo usermod -aG plugdev "$USER"; echo "plugdev に入れた: ログインし直す"; }
fi

echo "== 試しにビルド (Gradle と依存ライブラリを取ってくる)"
cd "$D/../android"
echo "sdk.dir=$ANDROID_HOME" > local.properties
./gradlew assembleDebug
echo "done: $D/../android/app/build/outputs/apk/debug/app-debug.apk"
echo "次: eusview/ubuntu/flash-android.sh  (USB でつないだ端末に入れて起動)"
