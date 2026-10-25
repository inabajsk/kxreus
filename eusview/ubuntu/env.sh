# EusView の Android 版を Ubuntu でビルドするための環境変数 (source して使う)
#   source eusview/ubuntu/env.sh
#   JAVA_HOME: JDK 17,  ANDROID_HOME: eusview/ubuntu/android-sdk (setup-android-sdk.sh で入れる)
EUSVIEW_UBUNTU="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export JAVA_HOME=${JAVA_HOME:-$(ls -d /usr/lib/jvm/java-17-openjdk-* 2>/dev/null | head -1)}
export ANDROID_HOME=${ANDROID_HOME:-$EUSVIEW_UBUNTU/android-sdk}
export ANDROID_SDK_ROOT=$ANDROID_HOME
# apt の古い adb (/usr/bin/adb, 1.0.39) より SDK の adb を先に
export PATH=$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$JAVA_HOME/bin:$PATH
