# EusView の Android 版を Ubuntu でビルドして端末に入れる（eusview/ubuntu/）

Mac で作った Android 版（`eusview/android`, Kotlin + Jetpack Compose + OpenGL ES 3.0 + ODE の C/C++）を、
Ubuntu 20.04 のコマンドラインでビルドして USB でつないだ Android 端末（Pixel 7a で確かめた）に書き込むための作業環境。
Android Studio は使わない。

```
eusview/ubuntu/
  setup-android-sdk.sh   クロス開発環境を作る（JDK 17, Android SDK・NDK・CMake, 試しにビルド）
  flash-android.sh       ビルドして USB の端末に書き込み, 起動する
  env.sh                 環境変数（JAVA_HOME, ANDROID_HOME, PATH）. source して使う
  android-sdk/           setup-android-sdk.sh が入れる Android SDK（約 2.5 GB, git に入れない）
```

## 1. クロス開発環境を作る（初回だけ）

```
cd ~/kxreus/eusview
ubuntu/setup-android-sdk.sh          # USB の権限も設定するときは --udev（sudo を使う）
```

やること:

| | 入れるもの | 場所 |
|---|---|---|
| 1 | JDK 17, curl, unzip, make（なければ `sudo apt-get install`） | `/usr/lib/jvm/java-17-openjdk-amd64` |
| 2 | Android のコマンドラインツール（`commandlinetools-linux-11076708`） | `ubuntu/android-sdk/cmdline-tools/latest` |
| 3 | `sdkmanager`: platform-tools, platforms;android-35, build-tools;35.0.0, ndk;27.2.12479018, cmake;3.22.1 | `ubuntu/android-sdk/` |
| 4 | （`--udev`）`/etc/udev/rules.d/51-android.rules`（Google・Samsung・Sony・Sharp）, plugdev グループ | |
| 5 | Gradle 8.10.2 と依存ライブラリ（`gradlew` が取ってくる）, 試しに `assembleDebug` | `~/.gradle` |

版は `android/app/build.gradle.kts`（compileSdk 35, NDK 27.2, CMake 3.22.1, AGP 8.7.3, Kotlin 2.0.21）に合わせてある。
ODE の静的ライブラリ（arm64-v8a, x86_64）は `android/third_party/ode` にリポジトリで入っているので作らなくてよい
（作り直すときは `android/third_party/build-ode-android.sh`, Linux では `ubuntu/android-sdk` を使う）。

## 2. 端末の準備（初回だけ）

1. 設定 → デバイス情報 → ビルド番号 を 7 回タップ（開発者向けオプションが出る）
2. 設定 → システム → 開発者向けオプション → USB デバッグ をオン
3. USB でつなぎ、端末の「USB デバッグを許可しますか?」で「このパソコンからは常に許可」→ 許可

## 3. ビルドして書き込む

```
ubuntu/flash-android.sh                 # デバッグ版をビルド → adb install -r → 起動
ubuntu/flash-android.sh --release       # リリース版（速い, debug の鍵で署名）
ubuntu/flash-android.sh --no-build      # 前にビルドした APK を入れるだけ
ubuntu/flash-android.sh --uninstall     # 先に端末のものを消してから（Mac で入れたものがあるとき）
ubuntu/flash-android.sh -s 3A101JEHN10249   # 端末が複数のとき（adb devices のシリアル）
ubuntu/flash-android.sh -- --es open khr20h2   # 起動の引数（android/README.md, eusview/README.md）
```

APK は `android/app/build/outputs/apk/{debug,release}/`（デバッグ版 約 26 MB）。
ロボットの JSON・画像（`eusview/robots/`）と BVH（`eusview/bvh/cache/`）はビルドのたびに APK にコピーされる。

`android/Makefile` も Ubuntu で使える（`uname` で Mac と切り替え, Linux では `ubuntu/android-sdk` と JDK 17 を使う）:

```
cd eusview/android
make sdk      # = ../ubuntu/setup-android-sdk.sh
make run      # ビルド → 書き込み → 起動
make log      # アプリのエラーのログ,  make shot  画面を shot.png に
```

手で gradle や adb を使うときは `source ubuntu/env.sh`（SDK の新しい adb が apt の `/usr/bin/adb` より先になる）。

## うまくいかないとき

- `adb devices` が `no permissions`: `ubuntu/setup-android-sdk.sh --udev` のあと USB をつなぎ直す（plugdev に入ったときはログインし直す）。
- `unauthorized`: 端末の「USB デバッグを許可」を押す（出ないときは USB デバッグを一度オフ・オン）。
- `adb server version (39) doesn't match this client`: apt の古い adb（1.0.39）のサーバが動いている。
  `flash-android.sh` は SDK の adb で立ち上げ直す。手でやるときは `source ubuntu/env.sh; adb kill-server; adb start-server`。
- 初めて入れると端末に Google Play プロテクトの確認が出て、答えるまでインストールが止まる。
- `INSTALL_FAILED_UPDATE_INCOMPATIBLE`: Mac で入れたもの（別の debug の鍵で署名）が端末にある。
  `ubuntu/flash-android.sh --uninstall` で消してから入れ直す（端末の `files/` の設定・置いた JSON も消える）。
  Mac と Ubuntu の両方から入れるなら、Mac の `~/.android/debug.keystore` を Ubuntu の `~/.android/` にコピーすると同じ鍵になり消さずに上書きできる。
- メモリ: `android/gradle.properties` で Gradle に 3 GB。

## 確かめたこと（2026-10-25）

Ubuntu 20.04（x86_64, OpenJDK 17.0.15）で `setup-android-sdk.sh` → `flash-android.sh` で Pixel 7a（Android 17）にビルド・書き込み・起動。
