// build_step_io_deck.js : EusLisp <-> STEP 双方向変換ライブラリ (eus2step.l / step-model.l) の説明スライド
//   cd ~/kxreus/slides/step_io && (cd tools && ./record-all.sh) && node build_step_io_deck.js
//   -> step_io.pptx   (動画は media/*.mp4、フォントは Windows 11 標準の BIZ UDPゴシック / BIZ UDゴシック)
const pptxgen = require('pptxgenjs');
const fs = require('fs');
const path = require('path');

const DIR = __dirname;
const MEDIA = path.join(DIR, 'media');
const W = 13.333, H = 7.5;
const C = { ink: '1E2A36', sub: '4F5D6B', mute: '8693A0', line: 'D5DCE3', light: 'F2F5F8', white: 'FFFFFF',
  orange: 'D9640F', teal: '187E78', blue: '2F66A8', plum: '74508F', dark: '18222D',
  paleO: 'FCEBDD', paleT: 'DFF1EF', paleB: 'E3ECF7', paleP: 'EEE6F4', code: '0F1720', codeText: 'E6EDF3' };
const FH = 'BIZ UDPGothic', FB = 'BIZ UDPGothic', FC = 'BIZ UDGothic';

const pres = new pptxgen();
pres.layout = 'LAYOUT_WIDE';
pres.title = 'EusLisp ⇄ STEP 双方向変換';
pres.author = 'kxreus';

// ------------------------------------------------------------------ helpers
let nameCount = 0;
const nm = (s) => `${s}-${++nameCount}`;
function text(s, t, x, y, w, h, o) {
  s.addText(t, Object.assign({ x, y, w, h, fontFace: FB, fontSize: 15, color: C.ink, margin: 0, valign: 'top',
    isTextBox: true, objectName: nm('text') }, o || {}));
}
function title(s, t, kicker) {
  if (kicker) text(s, kicker, 0.6, 0.34, 10, 0.3, { fontSize: 12, bold: true, color: C.orange });
  text(s, t, 0.6, 0.62, 12.1, 0.7, { fontSize: 28, bold: true, fontFace: FH });
}
function footer(s, t) { text(s, t, 0.6, 7.03, 12.1, 0.28, { fontSize: 10, color: C.mute }); }
function card(s, x, y, w, h, fill, line) {
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, fill: { color: fill || C.light },
    line: { color: line || fill || C.light, width: line ? 1.25 : 0.75 }, rectRadius: 0.08, objectName: nm('card') });
}
function bullets(s, items, x, y, w, h, fs, gap) {
  s.addText(items.map((it, i) => {
    const t = typeof it === 'string' ? { text: it } : it;
    return { text: t.text, options: Object.assign({ bullet: t.sub ? { indent: 14 } : { indent: 15 }, indentLevel: t.sub ? 1 : 0,
      breakLine: i < items.length - 1, paraSpaceAfter: gap == null ? 6 : gap,
      fontSize: t.sub ? (fs || 15) - 1.5 : (fs || 15), color: t.sub ? C.sub : C.ink, bold: !!t.bold }, t.o || {}) };
  }), { x, y, w, h, fontFace: FB, margin: 0, valign: 'top', isTextBox: true, objectName: nm('list') });
}
function code(s, lines, x, y, w, h, fs) {
  card(s, x, y, w, h, C.code);
  s.addText(lines.join('\n'), { x: x + 0.2, y: y + 0.15, w: w - 0.4, h: h - 0.3, fontFace: FC, fontSize: fs || 11.5,
    color: C.codeText, margin: 0, valign: 'top', isTextBox: true, objectName: nm('code'), paraSpaceAfter: 0 });
}
function chip(s, t, x, y, w, fill, color) {
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h: 0.34, fill: { color: fill }, line: { color: fill }, rectRadius: 0.17, objectName: nm('chip') });
  text(s, t, x, y + 0.04, w, 0.28, { fontSize: 11.5, bold: true, color: color || C.white, align: 'center' });
}
function b64(file) { return 'image/png;base64,' + fs.readFileSync(file).toString('base64'); }
function video(s, name, x, y, w, h) {
  s.addMedia({ type: 'video', path: path.join(MEDIA, name + '.mp4'), x, y, w, h,
    cover: b64(path.join(MEDIA, name + '.png')), objectName: nm('video-' + name) });
}
function image(s, file, x, y, w, h, o) {
  s.addImage(Object.assign({ path: path.join(MEDIA, file), x, y, w, h, objectName: nm('img') }, o || {}));
}
function caption(s, t, x, y, w) { text(s, t, x, y, w, 0.3, { fontSize: 11.5, color: C.sub, align: 'center' }); }

// ------------------------------------------------------------------ 1. title
{
  const s = pres.addSlide(); s.background = { color: C.dark };
  text(s, 'kxreus  /  eus2step.l  ・  step-model.l', 0.7, 0.75, 7, 0.35, { fontSize: 13, bold: true, color: 'F2A15F' });
  text(s, 'EusLisp ⇄ STEP\n双方向変換ライブラリ', 0.7, 1.35, 6.4, 1.9, { fontSize: 40, bold: true, color: C.white, fontFace: FH });
  text(s, 'winged-edge 型のロボットモデルを三角メッシュにせず、\n色付きの B-rep のまま STEP (AP214) に書き出し、\nそのSTEPから robot-model を復元する', 0.7, 3.45, 6.3, 1.3,
    { fontSize: 16, color: 'C9D3DD' });
  bullets(s, [
    'make-kxr-robot "name" :model nil の kxr ロボット 8 台',
    '~/jskeus/irteus/demo のサンプルモデル 10 種',
    '往復誤差 1e-6 mm 以下、FreeCAD で 18/18 ファイル valid',
  ].map(t => ({ text: t, o: { color: 'E6EDF3' } })), 0.7, 5.05, 6.3, 1.3, 14, 5);
  video(s, 'compare-kxrl2l5a3h2', 7.35, 0.9, 5.4, 5.4);
  text(s, '左: 元の kxrl2l5a3h2　右: STEP から読み込んだモデル', 7.35, 6.4, 5.4, 0.3, { fontSize: 12, color: 'C9D3DD', align: 'center' });
  s.addNotes('kxreus の winged-edge 型ロボットモデルと STEP の双方向変換。右の動画は同じ angle-vector を元のモデルと STEP から読み込んだモデルに与えて並べて動かしたもの。');
}

// ------------------------------------------------------------------ 2. summary
{
  const s = pres.addSlide();
  title(s, '作ったもの: 書き出し・読み込み・サンプル', 'まとめ');
  const cols = [
    ['eus2step.l', '書き出し  EusLisp → STEP', C.orange, C.paleO, [
      'robot-model / cascaded-link を汎用に扱う',
      'body の face / hole / edge / vertex をそのまま B-rep に',
      'body ごとの色を AP214 の STYLED_ITEM で',
      '関節・limb・end-coords・質量・姿勢をユーザ定義属性で',
      'scene-model や body のリストも書ける',
    ]],
    ['step-model.l', '読み込み  STEP → EusLisp', C.teal, C.paleT, [
      'STEP (ISO 10303-21) パーサを EusLisp で実装',
      'B-rep から winged-edge の body / faceset を再構築',
      '属性から link・joint・limb を戻し robot-model に',
      '他の CAD の STEP も平面・直線の面は読める',
      '従来の load-step-model (変換済みディレクトリ) も残す',
    ]],
    ['stps/', 'サンプルと使い方', C.blue, C.paleB, [
      'kxr ロボット 8 台 (ヒューマノイド・四脚・六脚・ケンタウロス)',
      'irteus/demo のモデル 10 種 (arm, hand, closed-loop, scene …)',
      'README.md に使い方とファイル構成',
      'convert-samples.l で作り直せる',
    ]],
  ];
  cols.forEach((c, i) => {
    const x = 0.6 + i * 4.1;
    card(s, x, 1.65, 3.9, 4.95, c[3]);
    text(s, c[0], x + 0.3, 1.9, 3.3, 0.45, { fontSize: 22, bold: true, color: c[2], fontFace: FC });
    text(s, c[1], x + 0.3, 2.42, 3.3, 0.35, { fontSize: 14, bold: true, color: C.ink });
    bullets(s, c[4].map(t => ({ text: t })), x + 0.3, 2.95, 3.35, 3.5, 14, 7);
  });
  footer(s, 'ファイル: ~/kxreus/eus2step.l  ~/kxreus/step-model.l  ~/kxreus/stps/  ~/kxreus/slides/step_io/');
}

// ------------------------------------------------------------------ 3. topology mapping
{
  const s = pres.addSlide();
  title(s, 'winged-edge の位相をそのまま STEP の B-rep に対応させる', '書き出し (1) 形状');
  const rows = [
    ['body', 'MANIFOLD_SOLID_BREP → CLOSED_SHELL', '閉じていない faceset は OPEN_SHELL'],
    ['face', 'ADVANCED_FACE + PLANE', '平面の法線は外周ループから計算'],
    ['face の外周', 'FACE_OUTER_BOUND → EDGE_LOOP', 'face の法線まわりに反時計回り'],
    ['hole', 'FACE_BOUND → EDGE_LOOP', 'eus の hole は時計回りで STEP と同じ規約'],
    ['edge', 'EDGE_CURVE + LINE', '1 本を両側の face が共有'],
    ['face 側の edge', 'ORIENTED_EDGE (.T. / .F.)', 'pvert から出るなら .T.'],
    ['vertex', 'VERTEX_POINT + CARTESIAN_POINT', 'link 座標系 (mm)'],
  ];
  const x0 = 0.6, y0 = 1.65, cw = [2.2, 4.35, 3.3], rh = 0.56;
  ['EusLisp', 'STEP エンティティ', '補足'].forEach((h, i) => {
    const x = x0 + cw.slice(0, i).reduce((a, b) => a + b, 0);
    text(s, h, x + 0.15, y0, cw[i] - 0.2, 0.35, { fontSize: 13, bold: true, color: C.mute });
  });
  rows.forEach((r, j) => {
    const y = y0 + 0.45 + j * rh;
    card(s, x0, y, cw[0] + cw[1] + cw[2], rh - 0.08, j % 2 ? C.white : C.light);
    r.forEach((t, i) => {
      const x = x0 + cw.slice(0, i).reduce((a, b) => a + b, 0);
      text(s, t, x + 0.15, y + 0.11, cw[i] - 0.25, 0.32, { fontSize: i === 1 ? 13 : 14, bold: i === 0, fontFace: i === 1 ? FC : FB,
        color: i === 1 ? C.teal : (i === 2 ? C.sub : C.ink) });
    });
  });
  // right: why
  card(s, 10.65, 1.65, 2.1, 4.85, C.paleO);
  text(s, 'なぜ B-rep か', 10.85, 1.85, 1.8, 0.35, { fontSize: 15, bold: true, color: C.orange });
  text(s, '三角メッシュにすると面・穴・稜線の構造が失われ、CAD で編集できない。\n\n:model nil の body は既に多面体の B-rep なので、STEP の位相に 1 対 1 で写せる。', 10.85, 2.3, 1.75, 4.0,
    { fontSize: 13, color: C.ink });
  footer(s, '厚さ 0 の退化 body（sample-robot の (make-cube 25 25 0)）はソリッドとして不正なので警告して書かない');
}

// ------------------------------------------------------------------ 4. assembly + colors
{
  const s = pres.addSlide();
  title(s, 'robot → link → body の組立品と AP214 の色', '書き出し (2) 構造と色');
  // tree
  const node = (t, x, y, w, fill, col) => { card(s, x, y, w, 0.5, fill); text(s, t, x, y + 0.12, w, 0.3, { fontSize: 13.5, bold: true, color: col, align: 'center', fontFace: FC }); };
  node('robot (組立品)', 0.9, 1.75, 2.6, C.paleB, C.blue);
  node('link (部品)', 0.9, 2.85, 2.6, C.paleT, C.teal);
  node('body (部品)', 0.9, 3.95, 2.6, C.paleO, C.orange);
  [[2.2, 2.25, 2.85], [2.2, 3.35, 3.95]].forEach(a => s.addShape(pres.shapes.LINE, { x: a[0], y: a[1], w: 0, h: a[2] - a[1], line: { color: C.mute, width: 1.5, endArrowType: 'triangle' }, objectName: nm('arrow') }));
  bullets(s, [
    { text: 'NEXT_ASSEMBLY_USAGE_OCCURRENCE で配置' },
    { text: 'link の形状は link 座標系・全関節角 0 の姿勢', sub: true },
    { text: '元の関節角は属性 angle-vector に保存', sub: true },
    { text: 'body が複数の link はサブアセンブリ' },
    { text: '1 部品に複数ソリッドだと FreeCAD 等で色が付かなかったため', sub: true },
    { text: '色は body ごとに' },
    { text: 'STYLED_ITEM → PRESENTATION_STYLE_ASSIGNMENT → SURFACE_STYLE_USAGE → … → COLOUR_RGB', sub: true },
  ], 0.9, 4.7, 5.3, 2.2, 14, 4);
  image(s, 'freecad-kxrl2l6a6h2.png', 6.55, 1.5, 3.1, 3.1);
  image(s, 'freecad-sample-arm.png', 9.7, 1.5, 3.1, 3.1);
  image(s, 'freecad-kxrl4c.png', 6.55, 4.0, 3.1, 3.1);
  image(s, 'freecad-sample-room-scene.png', 9.7, 4.0, 3.1, 3.1);
  text(s, 'FreeCAD 0.18 (OpenCASCADE) で開いたところ', 6.55, 7.0, 6.25, 0.3, { fontSize: 11.5, color: C.sub, align: 'center' });
}

// ------------------------------------------------------------------ 5. metadata
{
  const s = pres.addSlide();
  title(s, 'ロボットの情報は AP214 のユーザ定義属性に Lisp の値で入れる', '書き出し (3) 関節・limb・質量');
  code(s, [
    "#13893=PROPERTY_DEFINITION('eus-link','',#13021);",
    "#13901=DESCRIPTIVE_REPRESENTATION_ITEM('joint-name',':rarm-shoulder-p');",
    "#13902=DESCRIPTIVE_REPRESENTATION_ITEM('joint-index','0');",
    "#13903=DESCRIPTIVE_REPRESENTATION_ITEM('joint-class','rotational-joint');",
    "#13904=DESCRIPTIVE_REPRESENTATION_ITEM('joint-axis','#f(0.0 1.0 0.0)');",
    "#13905=DESCRIPTIVE_REPRESENTATION_ITEM('joint-parent-link','\"torso-link-l2l5\"');",
    "#13907=DESCRIPTIVE_REPRESENTATION_ITEM('joint-min','-180');",
    "#13908=DESCRIPTIVE_REPRESENTATION_ITEM('joint-max','180');",
    "#13909=DESCRIPTIVE_REPRESENTATION_ITEM('joint-max-velocity','7.479982508547');",
    "#13911=DESCRIPTIVE_REPRESENTATION_ITEM('joint-angle','30.0');",
  ], 0.6, 1.6, 7.5, 3.1, 11.5);
  const groups = [
    ['robot', C.blue, 'eus-name  robot-class  links  joint-list\nangle-vector  poses  limbs  end-coords'],
    ['link', C.teal, 'eus-name  link-index  parent(-index)  body-names\nweight  centroid  inertia-tensor'],
    ['joint', C.orange, 'joint-name/-index/-class/-axis  joint-parent-link(-index)\njoint-min/-max/-max-velocity/-max-torque/-angle'],
  ];
  groups.forEach((g, i) => {
    const y = 1.6 + i * 1.07;
    card(s, 8.35, y, 4.4, 0.96, C.light);
    chip(s, g[0], 8.55, y + 0.1, 1.0, g[1]);
    text(s, g[2], 8.55, y + 0.5, 4.1, 0.42, { fontSize: 11, fontFace: FC, color: C.ink });
  });
  bullets(s, [
    { text: 'CAD では「属性」として見え、形状の読み込みには影響しない' },
    { text: 'link は名前でなく番号で対応付ける (kxr の平行リンクや sample-hand で名前が重複するため)' },
    { text: '浮動小数は 12 桁で書く: EusLisp の print は 6 桁しか出さず (printer.c の %1.6e)、end-coords が 2e-4 mm ずれたため独自の printer を作った' },
    { text: 'kxr の :reset-pose など名前付き姿勢も保存し、読み込み後に (send r :reset-pose) で使える' },
  ], 0.6, 5.15, 12.1, 1.8, 14, 5);
}

// ------------------------------------------------------------------ 6. reader
{
  const s = pres.addSlide();
  title(s, '読み込み: パース → winged-edge 再構築 → robot-model', '読み込み');
  const steps = [
    ['1', 'パース', C.blue, ['エンティティ文字列を C 実装の組込み関数 (position / nsubstitute) で Lisp 構文に変え、read-from-string で一括して読む', '特殊文字を含む文字列だけ 1 文字ずつのパーサに回す', '2.5 MB で 8.2 秒 → 2.0 秒']],
    ['2', '形状', C.teal, ['VERTEX_POINT ごとに頂点セルを作り、ループの順に edge を作るか共有する (make-face-from-vertices と同じ方式を穴にも拡張)', 'FACE_BOUND を hole にして face を作る', '全 edge に両側の面があれば body、なければ faceset']],
    ['3', 'ロボット', C.orange, ['組立品をたどり link の世界座標に頂点を置く', 'bodyset は先頭の body しか assoc しないので残りも link に assoc', 'link-index で親子・関節・limb・end-coords を復元し angle-vector を戻す']],
  ];
  steps.forEach((st, i) => {
    const x = 0.6 + i * 4.1;
    card(s, x, 1.65, 3.9, 4.65, C.light);
    s.addShape(pres.shapes.OVAL, { x: x + 0.3, y: 1.9, w: 0.55, h: 0.55, fill: { color: st[2] }, line: { color: st[2] }, objectName: nm('num') });
    text(s, st[0], x + 0.3, 2.0, 0.55, 0.35, { fontSize: 18, bold: true, color: C.white, align: 'center' });
    text(s, st[1], x + 1.0, 1.98, 2.7, 0.4, { fontSize: 20, bold: true, color: st[2] });
    bullets(s, st[3].map(t => ({ text: t })), x + 0.3, 2.75, 3.35, 3.5, 13.5, 8);
  });
  text(s, '結果は step-robot (robot-model の派生クラス): :angle-vector, :inverse-kinematics, :rarm :end-coords, 関節名メソッド (:rarm-shoulder-p) がそのまま使える', 0.6, 6.5, 12.1, 0.45, { fontSize: 14, color: C.sub });
}

// ------------------------------------------------------------------ 7. usage
{
  const s = pres.addSlide();
  title(s, '使い方', 'API');
  code(s, [
    ';; ~/.eusrc が別ディレクトリを指すときは先に kxreus の eusrc.l を読む',
    '(load "~/kxreus/eusrc.l")',
    '(load "~/kxreus/eus2step.l")      ; 書き出し',
    '(load "~/kxreus/step-model.l")    ; 読み込み',
    '',
    ';; ---- 書き出し ----',
    '(kxr-robot-to-step "kxrl2l5a3h2")          ; -> stps/kxrl2l5a3h2.stp',
    '(dump-robot-step *robot* "foo.stp")        ; 任意の robot-model',
    '(dump-objects-step (list scene) "room.stp")  ; scene / bodyset / body',
    '(dump-bodies-step (list (make-cube 10 20 30)) "cube.stp")',
    '',
    ';; ---- 読み込み ----',
    '(setq *r* (load-step-robot "stps/kxrl2l5a3h2.stp"))',
    '(objects (list *r*))',
    '(send *r* :reset-pose)',
    '(send *r* :rarm :move-end-pos #f(0 0 -10) :world)',
    '(send *r* :rarm-shoulder-p :joint-angle 30)',
    '(send (read-step-file "foo.stp") :types)   ; 低レベル: エンティティ一覧',
  ], 0.6, 1.55, 8.1, 5.4, 12.5);
  card(s, 8.95, 1.55, 3.8, 5.4, C.paleT);
  text(s, '他の CAD の STEP', 9.2, 1.8, 3.3, 0.4, { fontSize: 17, bold: true, color: C.teal });
  bullets(s, [
    { text: 'アセンブリの部品インスタンスごとに link を作る（関節なし）' },
    { text: '平面 + 直線の面だけ winged-edge にできる' },
    { text: 'ADVANCED_FACE + PLANE + LINE / POLYLINE', sub: true },
    { text: 'FACETED_BREP + POLY_LOOP', sub: true },
    { text: '円筒・B-spline 等の曲面は警告して読み飛ばす' },
    { text: '単位 mm / m / inch は自動変換' },
  ], 9.2, 2.35, 3.35, 4.4, 14, 6);
}

// ------------------------------------------------------------------ 8. verification
{
  const s = pres.addSlide();
  title(s, '往復 (EusLisp → STEP → EusLisp) で元のモデルと一致', '検証');
  const hdr = ['モデル', 'link', 'joint', 'body', 'face', 'link位置誤差 mm', '読込 s', 'STEP MB'];
  const rows = [
    ['kxrl2l5a3h2', 23, 22, 148, 2237, '6.4e-9', '4.0', '2.8'],
    ['kxrl2l2a6h2', 23, 22, 143, 10830, '3.7e-9', '14.6', '9.8'],
    ['kxrl2l6a6h2', 31, 30, 171, 2430, '6.7e-9', '4.1', '3.0'],
    ['kxrl4b2 (尻尾)', 22, 21, 152, 2122, '3.5e-9', '4.4', '2.6'],
    ['kxrl4d', 20, 19, 144, 1909, '5.1e-9', '4.1', '2.3'],
    ['kxrl4c', 38, 37, 244, 3299, '3.5e-9', '7.6', '4.1'],
    ['kxrl6', 19, 18, 98, 1403, '3.2e-14', '2.3', '1.7'],
    ['kxra6g', 23, 22, 151, 10456, '3.7e-9', '13.3', '9.5'],
  ];
  const cw = [2.0, 0.7, 0.75, 0.75, 0.85, 1.55, 0.85, 0.95], x0 = 0.6, y0 = 1.6, rh = 0.5;
  const tw = cw.reduce((a, b) => a + b, 0);
  card(s, x0, y0, tw, rh, C.ink);
  hdr.forEach((h, i) => { const x = x0 + cw.slice(0, i).reduce((a, b) => a + b, 0); text(s, h, x + 0.08, y0 + 0.1, cw[i] - 0.12, 0.28, { fontSize: 11.5, bold: true, color: C.white, align: i ? 'right' : 'left' }); });
  rows.forEach((r, j) => {
    const y = y0 + rh * (j + 1);
    if (j % 2) card(s, x0, y, tw, rh, C.light);
    r.forEach((v, i) => { const x = x0 + cw.slice(0, i).reduce((a, b) => a + b, 0); text(s, String(v), x + 0.08, y + 0.1, cw[i] - 0.12, 0.28, { fontSize: 12.5, align: i ? 'right' : 'left', fontFace: i ? FC : FB }); });
  });
  text(s, 'kxr ロボット (make-kxr-robot "name" :model nil) と stps/*.stp の比較。link 位置はランダム姿勢 5 通りの最大誤差', x0, y0 + rh * 9 + 0.1, tw, 0.5, { fontSize: 11, color: C.mute });
  card(s, 9.35, 1.6, 3.4, 4.95, C.paleT);
  text(s, '一致を確かめた項目', 9.6, 1.82, 3.0, 0.35, { fontSize: 15, bold: true, color: C.teal });
  bullets(s, [
    { text: 'body ごとの面・稜線・頂点数（全一致）' },
    { text: '体積 (相対誤差 1e-8 以下)' },
    { text: '色・関節名・関節制限・angle-vector' },
    { text: 'limb の link 列・end-coords・reset-pose' },
    { text: 'IK の結果 (同じ関節角)' },
    { text: 'irteus/demo の 9 モデルも同様に一致、scene は bounding box 一致' },
    { text: 'FreeCAD で 18/18 ファイル isValid' },
  ], 9.6, 2.3, 2.95, 4.4, 13.5, 6);
}

// ------------------------------------------------------------------ 9. irteus demo
{
  const s = pres.addSlide();
  title(s, 'irteus/demo のサンプルモデルも同じように往復できる', '~/jskeus/irteus/demo');
  const vids = [['sample-robot', 'sample-robot (退化 body は除外)'], ['sample-arm', 'sarmclass (CSG の穴あき面)'],
    ['sample-hand', 'sample-hand (同名関節を番号で区別)'], ['sample-2dof-closed-link-robot', 'closed-link (sphere / linear joint)']];
  vids.forEach((v, i) => { const x = 0.6 + i * 3.06; video(s, v[0], x, 1.75, 2.9, 2.9); caption(s, v[1], x - 0.05, 4.75, 3.0); });
  const rest = ['sample-multidof-arm', 'sample-legged-robot（連動関節）', 'sample-1dof-closed-link-robot', 'sample-crank / sample-broom', 'sample-room-scene（scene-model、関節なし）'];
  card(s, 0.6, 5.5, 12.1, 1.0, C.light);
  text(s, 'ほかに: ' + rest.join('　・　'), 0.85, 5.68, 11.6, 0.65, { fontSize: 13.5, color: C.ink, valign: 'middle' });
}

// ------------------------------------------------------------------ 10. kxr gallery 1
{
  const s = pres.addSlide();
  title(s, 'STEP から読み込んだ kxr ロボットを動かす', 'サンプル (1)');
  const vids = [['kxrl2l6a6h2', 'kxrl2l6a6h2 ヒューマノイド'], ['kxrl4c', 'kxrl4c ケンタウロス (37 関節)'], ['kxrl6', 'kxrl6 六脚']];
  vids.forEach((v, i) => { const x = 0.6 + i * 4.1; video(s, v[0], x, 1.5, 3.9, 3.9); caption(s, v[1], x, 5.45, 3.9); });
  text(s, 'load-step-robot で読み込んだモデルに、reset-pose を中心に全関節を位相をずらした正弦波で与えて irtviewer で描画 (オフスクリーン描画を ffmpeg で動画化)', 0.6, 6.15, 12.1, 0.6, { fontSize: 13, color: C.sub });
}

// ------------------------------------------------------------------ 11. kxr gallery 2
{
  const s = pres.addSlide();
  title(s, '尻尾・カメラ頭部・STL 由来の部品も含めて復元', 'サンプル (2)');
  const vids = [['kxrl4b2', 'kxrl4b2 四脚 (追加 limb :tail)'], ['kxrl2l2a6h2', 'kxrl2l2a6h2 (STL の faceset を含む)'], ['kxra6g', 'kxra6g (10456 面)']];
  vids.forEach((v, i) => { const x = 0.6 + i * 4.1; video(s, v[0], x, 1.5, 3.9, 3.9); caption(s, v[1], x, 5.45, 3.9); });
  text(s, '閉じていない STL メッシュ (8886 面) は OPEN_SHELL で書き、読み込み時は stl2eus と同じ faceset に戻す', 0.6, 6.15, 12.1, 0.6, { fontSize: 13, color: C.sub });
}

// ------------------------------------------------------------------ 12. pitfalls
{
  const s = pres.addSlide();
  title(s, '作りながら見つかった落とし穴', '実装メモ');
  const items = [
    ['bodyset は先頭の body だけ assoc', '読み込んだ sample-robot の円柱が動かなかった。2 個目以降も link に assoc する'],
    ['defclass がアクセサ関数を自動定義', 'step-robot の slot poses で関数 step-robot-poses が上書きされた。関数名を変更'],
    ['print は浮動小数 6 桁', 'end-coords が 2e-4 mm ずれた。属性は 12 桁の独自 printer で書く'],
    ['文字列連結が O(n²)', '8886 面の CLOSED_SHELL で止まった。文字列ストリームで組み立てる'],
    ['開いた殻は body にできない', 'body :init が全 edge の両側の面を要求。faceset にする'],
    ['1 部品に複数ソリッドだと色が消える', 'FreeCAD 0.18 で確認。body を別部品にしてサブアセンブリ化'],
  ];
  items.forEach((it, i) => {
    const x = 0.6 + (i % 2) * 6.1, y = 1.6 + Math.floor(i / 2) * 1.75;
    card(s, x, y, 5.95, 1.55, i % 2 ? C.paleB : C.paleO);
    text(s, it[0], x + 0.3, y + 0.22, 5.4, 0.4, { fontSize: 16, bold: true, color: i % 2 ? C.blue : C.orange });
    text(s, it[1], x + 0.3, y + 0.7, 5.4, 0.75, { fontSize: 13.5, color: C.ink });
  });
}

// ------------------------------------------------------------------ 13. limits / next
{
  const s = pres.addSlide(); s.background = { color: C.dark };
  text(s, '制限と今後', 0.7, 0.7, 8, 0.6, { fontSize: 30, bold: true, color: C.white, fontFace: FH });
  const cols = [
    ['いまの制限', 'F2A15F', [
      '読み込めるのは平面・直線の面だけ (曲面は読み飛ばし)',
      '関節は AP242 の運動学エンティティではなく独自属性',
      'interlocking 関節など、メソッドで定義された振る舞いは移せない',
      'STL 由来の部品が多いと 10 MB 程度になる',
    ]],
    ['今後', '7FD3C9', [
      '曲面を指定許容誤差で多角形化して読む',
      'AP242 の KINEMATIC_JOINT 等も併せて書く',
      'kxrl4t は kxrbodyset.l の :shoulder-servo キーワードの不一致で生成時にエラー (今回は対象外)',
    ]],
  ];
  cols.forEach((c, i) => {
    const x = 0.7 + i * 6.1;
    text(s, c[0], x, 1.75, 5.6, 0.45, { fontSize: 19, bold: true, color: c[1] });
    bullets(s, c[2].map(t => ({ text: t, o: { color: 'E6EDF3' } })), x, 2.35, 5.6, 4.0, 15, 9);
  });
  text(s, 'サンプルの作り直し: cd ~/kxreus && irteusgl stps/convert-samples.l　動画: slides/step_io/tools/record-all.sh', 0.7, 6.75, 12, 0.35, { fontSize: 12, color: '9FB0C0' });
}

pres.writeFile({ fileName: path.join(DIR, 'step_io.pptx') }).then(f => console.log('wrote', f));
