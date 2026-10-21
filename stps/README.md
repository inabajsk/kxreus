# stps — EusLisp ⇄ STEP（ISO 10303-21 / AP214）双方向変換

EusLisp の winged-edge 型 body（face / hole / edge / vertex）で作られたロボットモデルを、
三角メッシュにせず多面体の境界表現（B-rep）のまま STEP に書き出し、そのSTEPを読み込んで
robot-model に戻すためのライブラリと、変換したサンプルモデルです。

| ファイル | 役割 |
|---|---|
| `~/kxreus/eus2step.l` | 書き出し（EusLisp → STEP） |
| `~/kxreus/step-model.l` | 読み込み（STEP → EusLisp）。従来の `load-step-model`（step2eus.py で変換したディレクトリの読み込み）に、STEP ファイルを直接読む機能を追加 |
| `stps/convert-samples.l` | このディレクトリのサンプルを作り直すスクリプト |
| `stps/*.stp` | kxr ロボット（`make-kxr-robot "name" :model nil`）の STEP |
| `stps/irteus-demo/*.stp` | `~/jskeus/irteus/demo` のサンプルモデルの STEP |

## 使い方

```lisp
;; ~/.eusrc が別ディレクトリ(khieus等)を指しているときは先に kxreus の eusrc.l を読む
(load "~/kxreus/eusrc.l")
(load "~/kxreus/eus2step.l")     ;; 書き出し
(load "~/kxreus/step-model.l")   ;; 読み込み

;; --- 書き出し ---
(kxr-robot-to-step "kxrl2l5a3h2")              ;; -> ~/kxreus/stps/kxrl2l5a3h2.stp
(dump-robot-step *robot* "foo.stp")            ;; 任意の robot-model / cascaded-link
(dump-robot-step (instance sample-robot :init) "sample-robot.stp")
(dump-objects-step (list obj1 obj2) "objs.stp");; body / bodyset / scene-model など(関節なし)
(dump-bodies-step (list (make-cube 10 20 30)) "cube.stp")

;; --- 読み込み ---
(setq *r* (load-step-robot "~/kxreus/stps/kxrl2l5a3h2.stp"))  ;; step-robot (robot-model)
(objects (list *r*))
(send *r* :angle-vector)                       ;; 元のモデルの姿勢
(send *r* :reset-pose)                         ;; 元のモデルの :reset-pose を保存してある
(send *r* :rarm :move-end-pos #f(0 0 -10) :world)   ;; limb / end-coords も復元
(send *r* :rarm-shoulder-p :joint-angle 30)    ;; 関節名でアクセス
(find-method *r* :rarm-shoulder-p)             ;; 関節名・追加limb(:tail)・姿勢名は実メソッド
(send (class *r*) :name)                       ;; -> step-robot-kxrl2l5a3h2 (モデルごとのサブクラス)
(send *r* :bodies)                             ;; winged-edge の body（色付き）

(setq sf (read-step-file "foo.stp"))           ;; 低レベル: パースしたエンティティ
(send sf :types)                               ;; エンティティ型ごとの個数
```

## STEP ファイルの構成

* スキーマは AP214（`AUTOMOTIVE_DESIGN`）、単位は mm。
* **形状**: 各 body を `MANIFOLD_SOLID_BREP` → `CLOSED_SHELL` → `ADVANCED_FACE`（`PLANE`）→
  `FACE_OUTER_BOUND` / `FACE_BOUND`（穴）→ `EDGE_LOOP` → `ORIENTED_EDGE` → `EDGE_CURVE`（`LINE`）→
  `VERTEX_POINT` で書く。winged-edge の edge は両側の face で共有されるので、STEP でも 1 本の
  `EDGE_CURVE` を `ORIENTED_EDGE` の向き (.T./.F.) で 2 つの face から共有する。
  閉じていない面の集合（STL 由来の faceset など）は `SHELL_BASED_SURFACE_MODEL` / `OPEN_SHELL`。
  厚さ 0 の退化した body（sample-robot の `(make-cube 25 25 0)`）は書かない。
* **色**: body ごとに `STYLED_ITEM` → `PRESENTATION_STYLE_ASSIGNMENT` → … → `COLOUR_RGB`
  （AP214 の標準的な色の付け方なので CAD でもそのまま色が出る）。
* **組立構造**: robot（組立品）→ link（部品）→ body（部品）。link の形状は link 座標系・全関節角 0 の
  姿勢で書き、`NEXT_ASSEMBLY_USAGE_OCCURRENCE` + `ITEM_DEFINED_TRANSFORMATION` で配置する。
  body が複数の link はサブアセンブリにする（1 部品に複数ソリッドを入れると CAD によっては色が付かないため）。
* **ロボットの情報**: `PROPERTY_DEFINITION` + `DESCRIPTIVE_REPRESENTATION_ITEM`（AP214 のユーザ定義属性）
  に Lisp で読める文字列として入れる。CAD では属性として見える。
  * robot: `eus-name robot-class links joint-list angle-vector poses limbs end-coords`
  * link : `eus-name link-index parent(-index) body-names weight centroid inertia-tensor`
    と、その link を子とする関節の `joint-name joint-index joint-class joint-axis joint-parent-link(-index)
    joint-min joint-max joint-max-velocity joint-max-torque joint-angle`
  * 浮動小数は 12 桁で書く（EusLisp の print は 6 桁しか出さないため独自の printer を使う）。

## 読み込みできる STEP

* eus2step.l で書いたファイル: 形状・色・リンク構造・関節（rotational / linear / sphere 等）・limb・
  end-coords・質量特性・姿勢が復元される。
* 他の CAD が出力した STEP（AP203/AP214/AP242）: アセンブリの各部品インスタンスを link にした
  関節のない step-robot になる。ただし winged-edge で表せる平面・直線の面
  （`ADVANCED_FACE`+`PLANE`+`LINE`/`POLYLINE`、`FACETED_BREP`/`POLY_LOOP`）だけを読み、
  円筒・B-spline などの曲面は警告を出して読み飛ばす。単位（mm / m / inch）は自動変換する。

## 検証

* 往復（EusLisp → STEP → EusLisp）で、元のモデルとリンク位置（ランダム姿勢 5 通り）・body ごとの
  面/稜線/頂点数・体積・色・関節名/制限・angle-vector・limb・end-coords・reset-pose・IK 結果を比較。
  リンク位置誤差は 1e-6 mm 以下、体積の相対誤差 1e-8 以下。
* FreeCAD 0.18（OpenCASCADE）で全ファイルが `isValid()`、色も表示されることを確認。

## サンプル

| ファイル | 元のモデル |
|---|---|
| `kxrl2l5a3h2.stp` | KXR ヒューマノイド（脚5自由度・腕3自由度・頭2自由度） |
| `kxrl2l2a6h2.stp` | KXR ヒューマノイド（M5StickV 頭部、STL 由来の faceset を含む） |
| `kxrl2l6a6h2.stp` | KXR ヒューマノイド（脚6自由度・腕6自由度） |
| `kxrl4b2.stp` | KXR 四脚（尻尾 = 追加の limb `:tail` を持つ） |
| `kxrl4d.stp` | KXR 犬型四脚 |
| `kxrl4c.stp` | KXR ケンタウロス型（4脚 + 2腕 + 頭 + 胴、37関節） |
| `kxrl6.stp` | KXR 六脚 |
| `kxra6g.stp` | KXR ヒューマノイド（腕6自由度 + グリッパ、10456 面） |
| `irteus-demo/sample-robot.stp` | `sample-robot-model.l` の sample-robot |
| `irteus-demo/sample-arm.stp` | `sample-arm-model.l` の sarmclass（CSG の穴あき面を含む） |
| `irteus-demo/sample-hand.stp` | `sample-hand-model.l` |
| `irteus-demo/sample-multidof-arm.stp` | `sample-multidof-arm-model.l` |
| `irteus-demo/sample-legged-robot.stp` | `special-joints.l` の連動関節脚ロボット |
| `irteus-demo/sample-{1,2}dof-closed-link-robot.stp` | `closed-loop.l`（sphere-joint / linear-joint を含む） |
| `irteus-demo/sample-crank.stp` / `sample-broom.stp` | `crank-motion.l` / `dual-arm-ik.l` の物体 |
| `irteus-demo/sample-room-scene.stp` | `scene.l` の部屋（scene-model、関節なし） |

作り直すとき: `cd ~/kxreus && irteusgl stps/convert-samples.l`
