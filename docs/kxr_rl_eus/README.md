# EusLisp から歩行の強化学習を回す（kxr-rl.l）

kxreus の irteusgl でロボットモデルを触りながら、そのまま学習用のモデルを作り、GPU マシンで学習を始め、途中経過を見て、途中のチェックポイントを irtviewer で再生し、追加学習を指定する。
学習そのもの（PyTorch・mjlab・rsl_rl）は GPU マシンの walking-kxr-rl（Python）が行う。kxreus 側は EusLisp だけで、ssh・rsync でそれを動かす。

| ファイル | 役割 |
|---|---|
| `kxr-train-model.l` | 学習用モデル一式を EusLisp だけで書き出す（URDF・STL・学習用 MJCF・home.json の base_height） |
| `eus2urdf.l` | URDF＋STL（`:package` で `package://<name>/meshes/`、`:separate-names t` でリンク名に `_2` を付けない） |
| `eus2mujoco.l` | MJCF（`:train t` で walking-kxr-rl の学習用の形） |
| `kxr-rl.l` | マシンの空き・学習の開始・途中経過・評価・irtviewer 再生・追加学習 |
| `docs/kxr_rl_eus/build_deck.js` | このスライド（`build.sh` で作る） |

## 使い方

```lisp
$ cd ~/kxreus; irteusgl kxr-rl.l
(kxr-rl-status)                                        ; 全マシンの GPU の空き（gpu-ledger status / nvidia-smi）
(kxr-rl-prepare "kxrl4t" :from "kxrl4t-c" :host :hatori)  ; 学習用モデルを作って hatori へ送る
(kxr-rl-train "l4t-a" "kxrl4t" :host :hatori :iterations 1500)   ; 学習を始める（gpu-ledger に記録）
(kxr-rl-progress "l4t-a")                              ; 反復数・報酬・エピソード長・残り時間
(kxr-rl-curve "l4t-a")                                 ; 学習曲線 → rl/l4t-a/curve.csv
(kxr-rl-eval "l4t-a" :eval-host :spark1)               ; 学習中の最新チェックポイントを別のマシンで評価
(kxr-rl-play "l4t-a")                                  ; その歩き方を irtviewer で再生
(kxr-rl-play "l4t-a" :record "rl/l4t-a/irt")           ; 連番画像と rl/l4t-a/irt.mp4 に録画
(kxr-rl-finetune "l4t-a" "l4t-b" :iterations 500 :env '(("KXR_OMNI_RANGE" . "0.5")))  ; 追加学習
(kxr-rl-jobs)                                          ; ジョブの一覧（rl/jobs.l に保存され、次に読み込んだときも残る）
```

- 学習側の名前とモデル: `*kxr-train-models*`（kxr-train-model.l）。例: `("kxrl4t" "kxrl4t-c")` は「学習側の名前は kxrl4t、モデルは背中に M5StickC（ベースつき）を載せた kxrl4t-c」。
  `(kxr-train-model-all)` で 12 機種（kxrl4t・kxrl4d・kxrl6・kxrl2g・kxra6g と kxrl2s シリーズ 7 機種）をまとめて作る。
- 新しいロボットは、walking-kxr-rl の `kxr_rl/robots.py` の DEFAULT_ROBOTS に名前を足し、立ち姿勢を一度だけ `robot/measure_home.py` で作る（MuJoCo で実際に立たせて探すので Python）。あとは kxr-train-model.l が関節角を保ったまま base_height を計算し直す。

## マシンの指定

`*kxr-rl-hosts*`（kxr-rl.l）にマシンごとに書く。

```lisp
(:hatori :ssh "hatori" :base "kxr_wireless_sim" :gpus (0) :ledger t)
(:ina24  :ssh "inaba@10.50.244.119" :jump "hatori" :base "kxr_wireless_sim" :gpus (0) :ledger t)  ; GPU1 は他の人の学習
(:spark1 :ssh "mi@spark1" :base "kxr_alt_sim" :gpus (0) :ledger nil :env "LC_ALL=C.UTF-8")
```

- `:base` はホームからの作業ディレクトリ。その下に `walking-kxr-rl/`（学習コードと venv）と `kxreus_assets/urdfs/` を置く。ジョブは `kxrrl/<id>/`（train.sh・train.log・state・eval/）。
- `:ledger t` のマシンでは、学習も評価も `~/bin/gpu-ledger run --by $KXR_RL_BY` で台帳に記録して動かす。GPU が「使用中」なら始めない（`:force t` は GPU の持ち主の了承を得たときだけ）。
- 学習中の GPU では評価もできない（使用中）ので、途中確認は `:eval-host` に空いているマシンを与える。チェックポイントを手元経由でコピーして、そこで評価する。
- `KXR_RL_BY` 環境変数で台帳の依頼元の名前を変える（既定 `u2004-eus`）。

## 評価と再生

- `kxr-rl-eval` は walking-kxr-rl の `tools/omni_eval.py` を動かす。全方向の指令（前・後・左・右・斜め・旋回・停止）で歩かせ、指令ごとの達成速度・転倒率（JSON）、MuJoCo の動画（mp4）、関節軌道（`--qpos-out` の JSON）を `rl/<id>/` に持ってくる。`:terrain "stairs_up"` などで地形。
- `kxr-rl-play` はその関節軌道を EusLisp のモデル（`*kxr-train-models*` の対応するモデル）に入れて irtviewer に再生する。`:record` で連番画像と mp4。

## スライド

`docs/kxr_rl_eus/build.sh`（`(kxr-rl-deck)` からも呼べる）。pptxgenjs の `build_deck.js` が `media/` の画像・動画と `rl/` の結果から `kxr_rl_eus.pptx` を作り、`pptx-video-sync` で動画を一斉再生にする。
