# atoms3_m5stickv_kxrl2s — kxrl2s シリーズ専用ファームウェア

kxrl2s と、足平の大きさなどを変えたバリエーション kxrl2s-xx のための独立したツリーです。
atoms3_m5stickv_kxrms/atoms3 を元にして、扱うロボットを kxrl2s 系だけにしてあります。
すべてのバリエーションは関節構成（30 関節）とサーボ配線が同じなので、方策の形（入力 101、出力 30）も共通です。

主な機能は 3 つです。

1. **スマートフォンからの操作**（従来と同じ）
   - ロボットの Web ページから操作します（`https://kxrl2s.local/` または SoftAP）。
   - スティックで前後・旋回・横移動ができます。
   - `downloadable_policies/<機種名>/` にある方策をダウンロードして使えます。
2. **PC 側ブリッジとの自動ペアリング（ESP-NOW）**
   - PC につないだ AtomS3 または ATOM Echo（`pc_bridge/`）が、チャネル 1〜13 を巡回してロボットを探し、自動でペアリングします。
   - MAC アドレスの書き込みは不要です。ロボットが SoftAP でもルーターに接続中でも動きます。
3. **PC 上での方策実行**
   - `tools/pc_policy.py` を使うと、ロボットは制御周期ごとに観測を PC に送り、PC が返した行動で動きます（搭載している方策の代わりに使われます）。
   - サーボの入出力、IMU、歩行位相、ホーミング、関節の可動範囲制限はロボット側に残ります。
   - 歩行指令はスマホのスティックから出せます。`--cmd` を指定すると PC から出します。

ハードウェアではまだ動作確認していません（ビルド、PC 側の擬似ブリッジ試験、Web ページのモック試験まで）。

## 構成

| パス | 内容 |
|---|---|
| `atoms3/` | ロボット（AtomS3 バックパック）のファームウェア。PlatformIO の `m5stack-atoms3` 環境 |
| `pc_bridge/` | PC 側ブリッジ。環境 `atoms3`（AtomS3）と `echo`（ATOM Echo / ATOM Lite） |
| `m5stickv/` | 頭部カメラ M5StickV 用のスクリプト（kxrms と同じもの） |
| `downloadable_policies/kxrl2s/` | スマホからダウンロードする方策（`manifest.json` と `.bin`） |
| `spec/kxrl2s/` | 学習済み ONNX と、それから生成した `deploy_spec.json` / `calibration.yaml` |
| `tools/make_spec.py` | MJCF と home.json から仕様ファイルを生成する |
| `tools/export_policy.py` | ONNX をファームに組み込むヘッダ（`atoms3/lib/policy/policy_*_kxrl2swalk.h`）に変換する |
| `tools/export_policy_upload.py` | ONNX をスマホからアップロードする `.bin`（int16）に変換する |
| `tools/bin2pt.py` | `.bin` を rsl_rl のチェックポイントに戻す（シミュレーションでの再評価用） |
| `tools/pc_policy.py` | PC 側の方策実行スクリプト |

## 書き込み

```bash
./flash.sh                 # ロボット（/dev/ttyACM0）
./flash.sh bridge          # PC 側ブリッジ: AtomS3（/dev/ttyACM0）
./flash.sh echo            # PC 側ブリッジ: ATOM Echo（/dev/ttyUSB0）
```

## PC で方策を動かす

1. ロボットを POLICY モードにします（AtomS3 のボタンを長押しして切り替え）。スマホのページは開いたままでかまいません。
2. ブリッジを PC につなぎます。LED が赤ならロボットを探している途中、緑ならペアリング済みです。
3. 次を実行します。
   ```bash
   uv run --with pyserial --with numpy --with onnxruntime tools/pc_policy.py \
       --port /dev/ttyACM0 --policy spec/kxrl2s/kxrl2s_walk_omni_v1.onnx
   # 配布用の .bin もそのまま使える:  --policy downloadable_policies/kxrl2s/kxrl2s_walk_omni_v1.bin
   # PC から歩行指令を出すとき:        --cmd 0.15 0 0   （RISE の後 RUN）
   ```
4. スマホで RISE、RUN を押してスティックで操作します。ページ上部に `PC policy (rtt … ms, miss …)` と表示されます。
5. Ctrl-C で終了すると、PC は制御を手放します。ロボットは 100 ms 以内に搭載の方策へ戻り、そのまま歩き続けます。

### 安全のための動作

- **行動が遅れたとき**: PC の行動が 12 ms 以内に届かなければ、直前の行動を使います（5 ステップまで）。それを超えると搭載の方策に切り替わります。
- **PC が止まったとき**: CLAIM が 300 ms 届かなければ、PC による制御は解除されます。
- **行動の上限**: PC から来た行動は ±8 に制限してから、さらに関節の可動範囲で制限します。
- **複数の PC がある場合**: 使用中のロボット（3 秒以内に通信があったもの）は、別のブリッジからの PAIR を拒否します。

### atominterface.l から使う

ブリッジは起動直後は RAW モードで、従来の ATOM Echo ブリッジと同じく、RCB-4 のバイト列をそのまま中継します。
atominterface.l の `:com-open` にブリッジのポートを指定すれば使えます。
pc_policy.py が開始の合図となるバイト列を送ったときだけ FRAMED モード（SLIP フレーム）に切り替わります。

## プロトコル

詳細は `atoms3/lib/espnow_link/kxr_espnow_proto.h` にあります（`pc_bridge/src/` にも同じものを置いています）。

- **探索**: ブリッジが PROBE をブロードキャストし、ロボットが HELLO で応答し、ブリッジが PAIR を送ってロボットが PAIR_ACK を返します。
- **方策の実行**: OBS（int16 で観測×1000、101 個）とそれに答える ACT（int16 で行動×1000、30 個、seq は OBS と同じ）をやり取りします。
- **補助のパケット**:
  - CLAIM: PC が制御を求める合図（0.1 秒ごと）
  - CMD: スマホや policy_teleop.py と同じ 9 バイトのフレーム
  - STATUS: ロボットの状態（5 Hz）
  - TELEM: CMD に対するテレメトリの返答

## バリエーション kxrl2s-xx の追加手順

1. walking-kxr-rl に `robot/mjcf/kxrl2s-xx/`（足平を変えた MJCF と home.json）を作って学習し、ONNX を書き出します。
2. `tools/make_spec.py kxrl2s-xx` で `spec/kxrl2s-xx/` を作ります。関節構成が同じなら、組み込みヘッダを作り直す必要はありません。
3. `atoms3/lib/policy/policy.h` の `RobotId` に `KXRL2S_XX` を足し、`policy.cpp` の `kRobots[]` に `KXRL2S_ROW("kxrl2s-xx")` を、`policy_mode.cpp` の `kSequenceSets[]` に `KXRL2S_SEQ` を、それぞれ 1 行ずつ足します。
4. `tools/export_policy_upload.py` で `.bin` を作り、`downloadable_policies/kxrl2s-xx/` に `manifest.json` と一緒に置きます。スマホのページは機種名からこのフォルダを自動で参照します。
5. ロボット側の機種は、スマホの「機種を確認・変更する」かシリアルの `robot kxrl2s-xx` で切り替えます（NVS に保存され、再起動後に有効になります）。

## 組み込み済みの方策

- **組み込みの方策**: kxrl2s ft7 model_19994（walking-kxr-rl、自己衝突あり、全方向）。全方向の速度範囲 ±0.3 m/s、±0.3 rad/s。
- **配布中の方策**: `omni-v1` は組み込みの方策と同じネットワークです。量子化した `.bin` をシミュレーションで読み戻して確かめた結果は次のとおりです。
  - 前進 0.18 m/s、後退 −0.19 m/s
  - 左 0.23 m/s、右 −0.21 m/s
  - 旋回 ±0.23 rad/s
  - 転倒なし

## 既知の制約と未確認の点

- **グリッパ**: サーボ 18 と 19 は 1 個で 2 関節を動かします。歩行の方策では使わないので、未接続（id 255）として扱っています。
- **アップロード用バッファ**: 136 KB を確保します（kxrms では 123 KB）。起動時に確保できるかどうかは、実機で確認が必要です。
- **制御周期**: 30 関節（うち 28 サーボ）の読み書きと PC の応答待ち（最大 12 ms）が 50 Hz の周期に収まるかどうかは、実機で確認が必要です。
- **シリアル速度**: ATOM Echo ブリッジの USB シリアルは 500000 baud です。OBS 1 フレームの転送に約 4 ms かかります。
