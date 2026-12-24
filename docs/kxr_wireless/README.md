# KXR ロボットの無線操縦（スマホ・PC）のスライド

- `kxr_wireless_control.pptx` : スライド本体（構成図・プログラムの場所と入れ方・操縦画面・5 機種のシミュレーション動画）
- `build_deck.js` : スライドを作るスクリプト（pptxgenjs）
- `media/` : スライドに入れる画像と動画（mp4 と同名の png が表紙）
- `tools/` : 素材を作ったスクリプト

## 作り直し方

```
cd docs/kxr_wireless
NODE_PATH=~/kxreus/eusview/docs/node_modules SKILL_DIR=<pptx スキルのディレクトリ> node build_deck.js
```
最後に `pptx-video-sync` があれば通す（動画の一斉再生）。

## 素材の作り方（tools/）

| 素材 | 作り方 |
|---|---|
| スマホ画面 `kxrms_*.png`, `gen1_kxrl4t.png` | `mock_robot.py <web_page.h> <policy.cpp> <robot> <port>` でファームウェアの HTML（`kWebPage` など）をそのまま配り、`/info`・`/c`・`/candidates` に模擬データで答える。`shoot2.py <url> <out.png> stick|robotview|none` で 390x844 のスマホ画面として撮る（playwright 1.44 + chromium。Ubuntu 20.04 では新しい playwright の chromium が入らない） |
| irtviewer 動画 `<robot>_irt.mp4` | `run_irt.sh <robot> <eusview の robots/kxr/<robot>.json> "4x2,8x2,20" out.mp4`。json のモーション（RCB-4 エミュレータで 50 fps にしたもの、eusview/export-motions.l）を EusLisp モデルに入れてオフスクリーンの irtviewer で撮る |
| MuJoCo 動画 `<robot>_motion.mp4` | `mj_motion.py <robot> out.mp4 "4x3,8x3,20,23"`（walking-kxr-rl の venv の python・MUJOCO_GL=egl）。walking-kxr-rl/robot/mjcf の MJCF に床と位置サーボ（kp 25・kd 1・最大 0.656 N·m）を足してモーションを目標角として流す。`NxK` はモーション N を K 回 |
| MuJoCo 方策動画 `<robot>_omni.mp4` | walking-kxr-rl/tools/omni_eval.py（KXR_OMNI_RANGE=0.3）。pro1 の omni-flat チェックポイントを ina-24 の GPU0 で再生 |
| モデル画像 `model_<robot>.png` | `snap.l`（make-kxr-robot :model nil → オフスクリーン irtviewer） |

kxrl2g の json は eusview/robots/kxr に無かったので、`EUSVIEW_DIR=<作業用コピー> EUSVIEW_ROBOTS=kxrl2g irteusgl eusview/export-motions.l` で作った（リポジトリの eusview/robots は変えていない）。

## わかったこと

- kxrl2g の RCB-4 モーションを MuJoCo でそのまま流すと、微細歩行・手を振るは立ったまま、高速歩行・挨拶・喜ぶは前に倒れる（サーボを 1.4 N·m・kp 60 にしても同じ）。運動学は EusLisp モデルと 0.01 mm で一致。
- kxrms の候補ロボットページ（`kRobotPickerPage`）の importmap に `three/examples/jsm/loaders/STLLoader.js` と `ColladaLoader.js` が無く、urdf-loader の import で失敗して 3D プレビューが出ない。a015caf で 2 行足して修正済み。

## 全方向方策の追加学習（2026-12-24、ina-24 GPU0）

`tools/run_ft.sh`（kxrl4t）・`tools/run_ft2g.sh`（kxrl2g）で学習し、`tools/eval4t.sh`・`tools/eval2g.sh` で `media/<robot>_omni_ft.mp4` を作った。
どちらも追跡報酬の幅が広すぎて「動かなくても報酬が取れる」のが原因だったので、幅だけを狭めて再開した。
`KXR_OMNI_STD`（前後・横）と `KXR_OMNI_WSTD`（旋回）は ina-24 の作業用コピー `~/kxr_wireless_sim/walking-kxr-rl/kxr_rl/env_cfgs.py` にだけ足した環境変数で、walking-kxr-rl 本体には入っていない。

| ロボット | 再開元 | 変更 | 結果（MuJoCo・転倒 0） |
|---|---|---|---|
| kxrl4t | payload-5k model_900 | 前後・横の幅 0.19 → 0.08、2900 回まで | 前後 0.02 → 0.07、横 0.02 → 0.06 m/s（指令 0.15）。前進中に右へ曲がる |
| kxrl2g | omni-flat model_2999 | 旋回の幅 0.71 → 0.15、4500 回まで | 旋回 0.02〜0.05 → 0.15 rad/s（指令 0.24）。旋回中に横へ 0.1 m/s ずれる |

チェックポイントは ina-24 の `~/kxr_wireless_sim/walking-kxr-rl/logs/rsl_rl/<robot>_walk/2026-12-24_*-ft-*` にだけあり、M5 用には変換していない。
