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
| MuJoCo 方策動画 `<robot>_omni*.mp4` | walking-kxr-rl/tools/omni_eval.py（KXR_OMNI_RANGE=0.3）を ina-24 の GPU0 で。スライドに入れているのは M5 に配布済みの .bin を `tools/bin2pt.py` で .pt に戻して再生したもの（`kxrl4d_omni_v2`・`kxrl4t_omni_v1`・`kxrl6_omni_v1`・`kxrl2g_omni_ft` = omni-v3）。`<robot>_omni.mp4` は最初に作った pro1 の omni-flat チェックポイント版で、今は使っていない |
| モデル画像 `model_<robot>.png` | `snap.l`（make-kxr-robot :model nil → オフスクリーン irtviewer） |

kxrl2g の json は eusview/robots/kxr に無かったので、`EUSVIEW_DIR=<作業用コピー> EUSVIEW_ROBOTS=kxrl2g irteusgl eusview/export-motions.l` で作った（リポジトリの eusview/robots は変えていない）。

## わかったこと

- kxrl2g の RCB-4 モーションを MuJoCo でそのまま流すと、微細歩行・手を振るは立ったまま、高速歩行・挨拶・喜ぶは前に倒れる（サーボを 1.4 N·m・kp 60 にしても同じ）。運動学は EusLisp モデルと 0.01 mm で一致。
- kxrms の候補ロボットページ（`kRobotPickerPage`）の importmap に `three/examples/jsm/loaders/STLLoader.js` と `ColladaLoader.js` が無く、urdf-loader の import で失敗して 3D プレビューが出ない。a015caf で 2 行足して修正済み。

## 全方向方策の追加学習（2026-12-24、ina-24 GPU0）

`tools/run_ft.sh`（kxrl4t）・`tools/run_ft2g.sh`（kxrl2g）で学習し、`tools/eval2g.sh` で `media/kxrl2g_omni_ft.mp4` を作った（kxrl4t は追加学習版を配布しなかったので、スライドには配布済み omni-v1 の動画 `media/kxrl4t_omni_v1.mp4` を入れた）。
どちらも追跡報酬の幅が広すぎて「動かなくても報酬が取れる」のが原因だったので、幅だけを狭めて再開した。
`KXR_OMNI_STD`（前後・横）と `KXR_OMNI_WSTD`（旋回）は ina-24 の作業用コピー `~/kxr_wireless_sim/walking-kxr-rl/kxr_rl/env_cfgs.py` にだけ足した環境変数で、walking-kxr-rl 本体には入っていない。

| ロボット | 再開元 | 変更 | 結果（MuJoCo・転倒 0） |
|---|---|---|---|
| kxrl4t | payload-5k model_900 | 前後・横の幅 0.19 → 0.08、2900 回まで | 前後 0.02 → 0.07、横 0.02 → 0.06 m/s（指令 0.15）。前進中に右へ曲がる。ただし配布済み omni-v1 もすでに 0.08 m/s 出ていた（下の表） |
| kxrl2g | omni-flat model_2999 | 旋回の幅 0.71 → 0.15、4500 回まで | 旋回 0.02〜0.05 → 0.15 rad/s（指令 0.24）。旋回中に横へ 0.1 m/s ずれる |

チェックポイントは ina-24 の `~/kxr_wireless_sim/walking-kxr-rl/logs/rsl_rl/<robot>_walk/2026-12-24_*-ft-*` にだけあり、M5 用には変換していない。

### 配布済み方策との比較（omni_eval・平地・16 台・M5 に入る量子化 .bin を `tools/bin2pt.py` で .pt に戻して評価）

| 方策 | 前 / 後 (m/s) | 左 / 右 (m/s) | 左旋回 / 右旋回 (rad/s) | 転倒 |
|---|---|---|---|---|
| kxrl2g omni-v1（配布済み） | 0.07 / −0.08 | 0.08 / −0.10 | 0.01 / −0.03 | 12% |
| kxrl2g omni-v2（配布済み） | 0.06 / −0.08 | 0.03 / −0.08 | 0.00 / −0.02 | 6% |
| **kxrl2g 追加学習 → omni-v3 として配布** | 0.20 / −0.20 | 0.18 / −0.17 | 0.16 / −0.16 | 0% |
| kxrl4t omni-v1（配布済み） | 0.08 / −0.08 | 0.07 / −0.07 | 0.17 / −0.19 | 0% |
| kxrl4t 追加学習（配布せず） | 0.08 / −0.08 | 0.06 / −0.07 | 0.16 / −0.16 | 0% |
| **kxrl4t 追加学習 2 回目 A → omni-v2-straight として配布** | 0.07 / −0.09 | 0.06 / −0.07 | 0.17 / −0.20 | 0% |

指令は kxrl2g 0.24 m/s、kxrl4t 0.15 m/s、旋回 0.24 rad/s。kxrl4t の追加学習は omni-v1 とほぼ同じで、前進中に右へ曲がる癖（−0.07 rad/s、v1 は −0.02）があるので配布しなかった。

### kxrl4d・kxrl6 の配布済み方策（同じ条件）

| 方策 | 前 / 後 (m/s) | 左 / 右 (m/s) | 左旋回 / 右旋回 (rad/s) | 転倒 |
|---|---|---|---|---|
| kxrl4d omni-v1 | 0.17 / −0.17 | 0.17 / −0.18 | 0.23 / −0.19 | 0% |
| **kxrl4d omni-v2（スライドに使用）** | 0.20 / −0.18 | 0.19 / −0.20 | 0.20 / −0.22 | 0% |
| kxrl4d omni-flat 3000 回（pro1、未配布） | 0.20 / −0.18 | 0.18 / −0.16 | 0.23 / −0.22 | 0% |
| **kxrl6 omni-v1（スライドに使用）** | 0.19 / −0.17 | 0.20 / −0.20 | 0.23 / −0.23 | 0% |
| kxrl6 omni-flat 3000 回（pro1、未配布） | 0.17 / −0.16 | 0.20 / −0.21 | 0.24 / −0.23 | 0% |

指令は kxrl4d 0.23 m/s、kxrl6 0.24 m/s、旋回 0.24 rad/s。own・walking-hand-rl は前進（own は旋回）専用で、全方向には動かない。omni-flat は配布済みとほぼ同じなので追加していない。

### kxrl4t 追加学習 2 回目（`tools/run_ft2.sh A|B`）

1 回目の追加学習版（2900 回）から 3000 回再開。A = 旋回の幅 0.71 → 0.25・entropy 0.005 → 0.002、B = A に加えて指令の上限 0.19 → 0.12 m/s・前後横の幅 0.06。
A は前進中の曲がりが −0.002 rad/s（omni-v1 −0.021、B −0.131）で、速さは omni-v1 とほぼ同じ（前 0.070 m/s）なので omni-v2-straight として配布した。
kxrl4t の前後・横は前進専用の方策でも 0.09 m/s 程度で、報酬の調整では 0.07〜0.09 m/s で頭打ち。速くするなら歩く周期（KXR_GAIT_PERIOD、既定 0.6 s）やサーボのモデルを変える必要がある。

## 自己衝突（脚どうしのめり込み）と撮り直し（2026-12-24）

walking-kxr-rl の MuJoCo モデルは部品どうしの衝突を切っていた（URDF→MJCF 変換＝scikit-robot の初期設定を walking-hand-rl から引き継いだまま）。
そのため kxrl2g の omni-v3 は膝・足首を最大 3 cm めり込ませて歩いていた（特に横歩き）。自己衝突ありで再生すると 38% 転倒する。

walking-kxr-rl 本体の変更（切り替えなし・常に有効）:
- `kxr_rl/robot_cfg.py` `self_collision_plan`: 胴体の直接の子ごとに部品をグループ（脚・腕・頭）に分け、違うグループどうし・胴体とは衝突させる。立ち姿勢で 0.5 mm 以上重なる組は除外（4 機種とも該当なし）。
- `kxr_rl/env_cfgs.py`: 部品どうしの接触に減点 `self_collisions`（0.05 N 超、重み 2）。2 足は `feet_lateral_gap`（足平の横の間隔が立ち姿勢より 3 mm 以上狭いと減点）。`KXR_OMNI_STD` / `KXR_OMNI_WSTD` もここに入れた。

自己衝突ありでの評価（`tools/omni_eval_selfcol.py`: 違うグループの部品どうしの距離を毎ステップ測る）:

| 方策 | 前 / 後 | 左 / 右 (m/s) | 旋回 (rad/s) | 接触したステップ | 転倒 |
|---|---|---|---|---|---|
| kxrl2g omni-v3 | 0.02 / −0.03 | 0.05 / −0.04 | 0.02 / −0.04 | 52% | 38% |
| **kxrl2g omni-v4**（`run_selfcol2g.sh` → `run_sc2g.sh` → `run_free.sh kxrl2g`、11495 回） | 0.19 / −0.18 | 0.13 / −0.13 | 0.17 / −0.14 | 0% | 0% |
| kxrl4d omni-v2 | 0.19 / −0.20 | 0.16 / −0.20 | 0.21 / −0.21 | 9% | 0% |
| **kxrl4d omni-v3**（`run_free.sh kxrl4d`、omni-v2 から 2000 回） | 0.19 / −0.19 | 0.20 / −0.19 | 0.21 / −0.21 | 0% | 0% |
| kxrl4t omni-v1・omni-v2-straight | 変化なし | | | 0% | 0% |
| kxrl6 omni-v1 | 変化なし | | | 0% | 0% |

（M5 用に量子化した .bin を `tools/bin2pt.py` で戻して評価。kxrl2g omni-v4 と kxrl4d omni-v3 は m5stack/*/downloadable_policies に追加。）

MuJoCo の動画はすべて自己衝突ありで撮り直した。`tools/mj_motion.py` は `self_collision_plan` を読む（モデルを組んだあとに geom の contype を変えるときは body_contype/body_conaffinity も更新しないと MuJoCo の粗い絞り込みで衝突が出ない）。
`media/kxrl2g_front_cmp.mp4` は正面からの横歩き比較（`tools/front.sh`、`tools/omni_eval_cam.py`。左の omni-v3 は自己衝突なしの元のコードで再生）。
RCB-4 のモーションは自己衝突ありでも同じ結果（kxrl2g の高速歩行・挨拶・喜ぶは倒れる。手を振るは左右の部品が 0.4 cm 触れる）。irtviewer の動画は運動学の再生なので変わらない。

## kxra6g の全方向方策（2026-12-25、MuJoCo のみ）

walking-kxr-rl の kxra6g（腕 6 軸 + 2 軸の脚）は両腕の先と両足の 4 点で立つ。自己衝突ありで新規に 4000 回（`tools/run_a6g.sh`）、
前進が 0.07 m/s と遅かったので `KXR_OMNI_STD=0.12` で 2000 回追加（`tools/run_a6gft.sh`）。
自己衝突ありの omni_eval（指令 0.20 m/s・0.24 rad/s）: 前 0.12・後 −0.13・左 0.16・右 −0.15 m/s・旋回 0.24 rad/s、転倒なし、接触 0%。
動画は `media/kxra6g_omni.mp4`。M5 には未配布（kxra6g の POLICY モードは今は RCB-4 のモーション表を呼ぶ）。

## kxrl2s の全方向方策（2026-12-25、MuJoCo のみ）

- モデル: `models/kxrl2s.l` から `eus2urdf.l` で `urdfs/kxrl2s/`（URDF + STL）を作り（リンク名の `_2` は外した。mesh は `package://kxrl2s/meshes/`）、
  `walking-kxr-rl/robot/build_mjcf.py kxrl2s` と `measure_home.py kxrl2s` で MJCF と立ち姿勢を作成。`kxr_rl/robots.py` の DEFAULT_ROBOTS に追加。
  urdfs/ はほかの機種と同じくリポジトリに入れていない。作り直すときは kxreus で
  `irteusgl "(load \"~/kxreus/eusrc.l\")" "(require :rcb4robots)" "(load \"eus2urdf.l\")" "(native-robot-to-urdf-file \"kxrl2s\" :outfile \".../urdfs/kxrl2s/urdf/kxrl2s.urdf\" :mesh-dir \".../urdfs/kxrl2s/meshes\")"`。
- 立ち姿勢の腕: 0 のままだと股関節を前に振るとグリッパと太ももの隙間が 0.5 mm しかなく、自己衝突ありでは前に踏み出せない。home.json の肩ロールを ±0.3 rad（外に開く）にした（隙間 2.6 cm）。
- 学習（`tools/run_l2s.sh`, `run_l2sft.sh`, `chain_l2s67.sh`）: 新規 4000 回 → ft1 `KXR_OMNI_STD=0.12` → ft2 0.08 → ft3 探索 0.005 → ft4 腕を開いた立ち姿勢 → ft5 歩行周期 0.45 s（効果なし）→ ft6 前進のみ（`KXR_OMNI_RANGE=0`）→ ft7 全方向に戻す。

| 段階 | 前 / 後 | 左 / 右 (m/s) | 旋回 (rad/s) | 転倒 | 接触 |
|---|---|---|---|---|---|
| 新規 4000 回 | 0.13 / −0.13 | 0.06 / −0.07 | 0.22〜0.24 | 0 | 0% |
| ft4（腕を開く） | 0.14 / −0.18 | 0.20 / −0.21 | 0.23〜0.24 | 0 | 0% |
| ft6（前進のみ） | 0.21 / −0.12 | 0.05 / −0.10 | 0.04〜0.16 | 31% | 0.5% |
| **ft7（採用, model_19994）** | 0.19 / −0.19 | 0.22 / −0.22 | 0.21〜0.23 | 0 | 0% |

前進だけで止まっていた（0.14 m/s）のは、全方向で最初から学習すると横歩きに偏るため。前進だけを先に学習してから全方向に戻すと解消した（kxrl2g も前進から全方向の順だった）。

## スマホのスティックで横移動（2026-12-25、kxrms ファーム）

以前のファームは、アップロードした全方向方策にも組み込みの前進専用方策の指令範囲を当てていた（vx 0.15〜0.3、vy 0、wz 0）。
`atoms3_m5stickv_kxrms` / `m5stickc_m5stickv_kxrms` で、名前が omni で始まる方策（ページが送る omni=1、保存時は `.omn` の印ファイル）だけ
vx・vy ±min(0.3, 機種の vx 上限)、wz ±0.3 を通すようにした。操縦ページはその方策の実行中、上下 = 前後（後退あり）、左右 = 旋回 または「左右: 横移動」ボタンで vy。

## kxrl2s シリーズ専用ファーム（2026-12-25、6 章・スライド 34〜39）

- ファーム本体は `m5stack/atoms3_m5stickv_kxrl2s/`（README.md に詳細）。スライドは 6 枚: 章の扉、システム構成図（各要素に置くフォルダとプログラム）、フォルダとプログラムの対応表、4 通りの使い方、ESP-NOW の自動ペアリングと PC 方策実行の流れ、バリエーション kxrl2s-xx の追加手順と現状。
- 操縦ページの画像 `media/kxrl2s_page.png` は、ファームの web_page.h を模擬サーバで表示して撮ったもの（PC policy 表示中）。
- これに合わせて「注意とまとめ」は 07 章になった。実機ではまだ確認していない。
