// EusLisp から歩行の強化学習を回す (kxr-rl.l)
//   cd ~/kxreus/docs/kxr_rl_eus; ./build.sh
//   NODE_PATH=<pptxgenjs のある node_modules> SKILL_DIR=<pptx スキル> node build_deck.js [out.pptx]
const pptxgen = require("pptxgenjs");
const fs = require("fs");
const path = require("path");
const { applyTheme } = require(process.env.SKILL_DIR + "/scripts/apply_theme.js");

const W = __dirname;
const OUT = process.argv[2] || path.join(W, "kxr_rl_eus.pptx");
const M = (f) => path.join(W, "media", f);
const has = (f) => fs.existsSync(M(f));

const THEME = {
  name: "kxr-rl eus",
  headFontFace: "BIZ UDPGothic",
  bodyFontFace: "BIZ UDPGothic",
  colors: {
    dk1: "16202E", lt1: "FFFFFF", dk2: "2E3B4E", lt2: "EEF2F6",
    accent1: "E8772E", // M5 orange (ESP32 boards)
    accent2: "2F7DBF", // Wi-Fi / phone blue
    accent3: "3E9B6E", // RCB-4 / robot green
    accent4: "8C5CC7", // ESP-NOW / ATOM Echo purple
    accent5: "C8463D", // warnings
    accent6: "5F6B7A",
    hlink: "2F7DBF", folHlink: "8C5CC7",
  },
};
const HEX = THEME.colors;
const MONO = "BIZ UDGothic";

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
pres.title = "EusLisp から歩行の強化学習を回す（kxr-rl.l）";
pres.author = "Masayuki Inaba";
pres.subject = "kxr-rl.l: generating the training models in EusLisp and driving walking-kxr-rl from irteusgl";
const C = pres.SchemeColor;

// ---------- layouts ----------
const FOOT = "kxreus — EusLisp から歩行の強化学習を回す（kxr-rl.l）";
pres.defineSlideMaster({
  title: "TITLE_DARK",
  background: { color: C.text1 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: 0.8, y: 1.7, w: 11.7, h: 1.8, fontSize: 38, bold: true, color: C.background1, valign: "bottom", align: "left", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "body", type: "body", x: 0.8, y: 3.75, w: 11.7, h: 2.2, fontSize: 18, color: "C9D6E8", valign: "top", align: "left", margin: 0 }, text: "" } },
  ],
});
pres.defineSlideMaster({
  title: "SECTION",
  background: { color: C.text1 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: 2.4, y: 2.6, w: 10.2, h: 1.1, fontSize: 36, bold: true, color: C.background1, valign: "bottom", align: "left", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "body", type: "body", x: 2.4, y: 3.85, w: 10.2, h: 1.6, fontSize: 17, color: "C9D6E8", valign: "top", align: "left", margin: 0 }, text: "" } },
  ],
  slideNumber: { x: 12.3, y: 7.0, w: 0.6, h: 0.3, fontSize: 9, color: "8090B0", align: "right" },
});
pres.defineSlideMaster({
  title: "CONTENT",
  background: { color: C.background1 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: 0.55, y: 0.28, w: 12.2, h: 0.75, fontSize: 28, bold: true, color: C.text1, valign: "middle", align: "left", margin: 0 }, text: "" } },
    { text: { text: FOOT, options: { x: 0.55, y: 7.05, w: 8, h: 0.28, fontSize: 9, color: C.accent6, margin: 0 } } },
  ],
  slideNumber: { x: 12.15, y: 7.05, w: 0.6, h: 0.28, fontSize: 9, color: C.accent6, align: "right" },
});

let objN = 0;
const nm = (k) => `${k}-${++objN}`;
let curSection = "";
function section(title) { curSection = title; pres.addSection({ title }); }
function content(title) {
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: curSection });
  s.addText(title, { placeholder: "title" });
  return s;
}
function sectionSlide(title, body, num) {
  section(title);
  const s = pres.addSlide({ masterName: "SECTION", sectionTitle: curSection });
  s.addText(title, { placeholder: "title" });
  if (body) s.addText(body, { placeholder: "body" });
  s.addText(num, { x: 0.8, y: 2.6, w: 1.4, h: 1.1, fontSize: 60, bold: true, color: HEX.accent1, align: "left", valign: "bottom", margin: 0, isTextBox: true, objectName: nm("secnum") });
  return s;
}
// テキスト（箇条書き）: items = ["...", {t:"...", b:true}, ...]
function bullets(s, items, x, y, w, h, fs = 15, opt = {}) {
  const arr = items.map((it, i) => {
    const o = typeof it === "string" ? { t: it } : it;
    return { text: o.t, options: { bullet: o.nob ? false : { indent: 16 }, bold: !!o.b, color: o.c || HEX.dk1, fontSize: o.fs || fs, indentLevel: o.lv || 0, breakLine: i < items.length - 1, paraSpaceAfter: 5 } };
  });
  s.addText(arr, { x, y, w, h, valign: "top", margin: 0.04, isTextBox: true, objectName: nm("bullets"), ...opt });
}
function txt(s, t, x, y, w, h, o = {}) {
  s.addText(t, { x, y, w, h, fontSize: 14, color: HEX.dk1, valign: "top", margin: 0, isTextBox: true, objectName: nm("text"), ...o });
}
function code(s, text, x, y, w, h, fs) {
  s.addText(text, { x, y, w, h, shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.06, fill: { color: "1B2433" }, color: "E8ECF3", fontFace: MONO, fontSize: fs || 11, valign: "top", margin: 0.14, isTextBox: true, objectName: nm("code") });
}
// 角丸カード（背景は薄い色・影なし）
function card(s, x, y, w, h, fill = HEX.lt2) {
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.08, fill: { color: fill }, line: { color: fill }, objectName: nm("card") });
}
// 構成図の箱: 見出し+説明
function box(s, x, y, w, h, title, sub, color, o = {}) {
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.1, fill: { color: o.fill || "FFFFFF" }, line: { color, width: 2 }, objectName: nm("box") });
  s.addText(title, { x: x + 0.08, y: y + 0.06, w: w - 0.16, h: 0.36, fontSize: o.tfs || 14, bold: true, color, align: "center", valign: "middle", margin: 0, isTextBox: true, objectName: nm("box-title") });
  if (sub) s.addText(sub, { x: x + 0.1, y: y + 0.42, w: w - 0.2, h: h - 0.48, fontSize: o.sfs || 11, color: HEX.dk2, align: "center", valign: "top", margin: 0, isTextBox: true, objectName: nm("box-sub") });
}
// 矢印（両方向も可）+ ラベル
function arrow(s, x1, y1, x2, y2, label, color = HEX.accent6, o = {}) {
  const x = Math.min(x1, x2), y = Math.min(y1, y2);
  const w = Math.max(Math.abs(x2 - x1), 0.001), h = Math.max(Math.abs(y2 - y1), 0.001);
  s.addShape(pres.shapes.LINE, { x, y, w, h, flipH: x2 < x1, flipV: y2 < y1, line: { color, width: o.lw || 2.25, dashType: o.dash || "solid", endArrowType: "triangle", beginArrowType: o.both ? "triangle" : undefined }, objectName: nm("arrow") });
  if (label) {
    const lw = o.labw || 2.2;
    s.addText(label, { x: (x1 + x2) / 2 - lw / 2 + (o.dx || 0), y: (y1 + y2) / 2 - 0.42 + (o.dy || 0), w: lw, h: 0.36, fontSize: o.lfs || 10.5, color, bold: true, align: "center", valign: "middle", margin: 0, isTextBox: true, objectName: nm("arrow-label") });
  }
}
function img(s, f, x, y, w, h, o = {}) {
  s.addImage({ path: M(f), x, y, w, h, objectName: nm("img-" + f), altText: o.alt || f, ...(o.sizing ? { sizing: o.sizing } : {}) });
}
// 画像を枠内に縦横比を保って収める（中央寄せ）
const sizeOf = (() => {
  const cache = {};
  return (f) => {
    if (cache[f]) return cache[f];
    const b = fs.readFileSync(M(f));
    const r = [b.readUInt32BE(16), b.readUInt32BE(20)]; // PNG IHDR
    return (cache[f] = r);
  };
})();
function fit(s, f, x, y, w, h, o = {}) {
  const [iw, ih] = sizeOf(f);
  const k = Math.min(w / iw, h / ih);
  const ww = iw * k, hh = ih * k;
  img(s, f, x + (w - ww) / 2, y + (o.top ? 0 : (h - hh) / 2), ww, hh, o);
  return { x: x + (w - ww) / 2, y: y + (o.top ? 0 : (h - hh) / 2), w: ww, h: hh };
}
// 動画: mp4 + 表紙 png（同名）。枠内に縦横比を保って置く
function vid(s, base, x, y, w, h, cap) {
  const mp4 = M(base + ".mp4"), png = base + ".png";
  if (!fs.existsSync(mp4)) { txt(s, `(動画 ${base}.mp4 なし)`, x, y, w, 0.4, { color: HEX.accent5 }); return; }
  const [iw, ih] = sizeOf(png);
  const k = Math.min(w / iw, (h - (cap ? 0.34 : 0)) / ih);
  const ww = iw * k, hh = ih * k, xx = x + (w - ww) / 2;
  s.addMedia({ type: "video", path: mp4, cover: "data:image/png;base64," + fs.readFileSync(M(png)).toString("base64"), x: xx, y, w: ww, h: hh, objectName: nm("video-" + base) });
  if (cap) txt(s, cap, x, y + hh + 0.05, w, 0.3, { fontSize: 11, color: HEX.accent6, align: "center" });
}
function pill(s, t, x, y, w, color, o = {}) {
  s.addText(t, { x, y, w, h: o.h || 0.32, shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.16, fill: { color }, color: "FFFFFF", fontSize: o.fs || 11, bold: true, align: "center", valign: "middle", margin: 0, isTextBox: true, objectName: nm("pill") });
}
function table(s, rows, x, y, w, colW, o = {}) {
  const fsz = o.fs || 11.5;
  const data = rows.map((r, i) => r.map((c) => ({
    text: c, options: {
      fontSize: fsz, color: i === 0 ? "FFFFFF" : HEX.dk1, bold: i === 0, fill: { color: i === 0 ? HEX.dk2 : (i % 2 ? "FFFFFF" : HEX.lt2) },
      valign: "middle", margin: [3, 5, 3, 5],
    },
  })));
  s.addTable(data, { x, y, w, colW, border: { type: "solid", pt: 0.5, color: "C9D2DD" }, objectName: nm("table"), rowH: o.rowH });
}

// ---------- data ----------
const D = (f) => path.join(W, "data", f);
const J = (f) => (fs.existsSync(D(f)) ? JSON.parse(fs.readFileSync(D(f))) : null);
function summ(d) {
  if (!d) return null;
  const S = {};
  d.segments.forEach((g) => (S[g.segment] = g.achieved_mean));
  return { F: S.FORWARD[0], B: S.BACKWARD[0], L: S.LEFT[1], R: S.RIGHT[1], TL: S["TURN LEFT"][2], TR: S["TURN RIGHT"][2], fall: d.fall_rate_any };
}
const f2 = (v) => (v === undefined || v === null ? "—" : (v >= 0 ? "+" : "") + v.toFixed(2));
const pc = (v) => (v === undefined || v === null ? "—" : Math.round(v * 100) + "%");
function csv(f) {
  if (!fs.existsSync(D(f))) return [];
  const L = fs.readFileSync(D(f), "utf8").trim().split("\n").slice(1);
  return L.map((l) => l.split(",").map(Number));
}
// 再開直後の約 40 回は、平均がまだ短いエピソードだけから計算されて低く出る（エピソード長 < 900 の行は外す）
const CUR = csv("curve_l4t-demo1.csv").concat(csv("curve_l4t-demo2.csv").filter((r) => r[2] >= 900));
const VCMD = (J("l4t-demo2_final.json") || {}).v_cmd;
const EV = { mid: summ(J("l4t-demo1_model_700.json")), fin: summ(J("l4t-demo1_model_1499.json")), ft: summ(J("l4t-demo2_final.json")) };
const NOTE = J("notes.json") || {};

// ======================================================================
// 表紙
// ======================================================================
section("はじめに");
{
  const s = pres.addSlide({ masterName: "TITLE_DARK", sectionTitle: curSection });
  s.addText("EusLisp から歩行の強化学習を回す\nkxr-rl.l", { placeholder: "title" });
  s.addText("irteusgl でロボットモデルを触りながら、学習用モデルの生成・GPU マシンでの学習・途中経過の確認・irtviewer での再生・追加学習までを行う", { placeholder: "body" });
}
{
  const s = content("ねらい：学習の外側をすべて EusLisp に");
  bullets(s, [
    { t: "学習そのもの（PyTorch・mjlab・rsl_rl・MuJoCo Warp）は GPU マシンの walking-kxr-rl（Python）がする", b: true },
    "それ以外の「学習環境を作る・学習を始める・様子を見る・結果を見る・次の学習を決める」を、kxreus の irteusgl の中から行う",
    { t: "学習用モデルを EusLisp だけで作る（kxr-train-model.l）", b: true },
    { t: "eus2urdf.l で URDF＋STL、eus2mujoco.l の :train t で学習用 MJCF、home.json の胴の高さも EusLisp の幾何計算", lv: 1 },
    { t: "これまで使っていた Python の build_mjcf.py（scikit-robot）・高さ合わせのスクリプト・sed による後処理が要らなくなった", lv: 1 },
    { t: "学習を回す（kxr-rl.l）", b: true },
    { t: "マシンの空き → 学習開始（gpu-ledger に記録）→ 途中経過 → 途中のチェックポイントの評価 → irtviewer で再生 → 追加学習", lv: 1 },
    { t: "使ってみた例：背中に M5StickC（ベースつき）を載せた kxrl4t-c を hatori で 1500 回学習し、500 回追加学習", lv: 1 },
  ], 0.6, 1.25, 7.4, 5.5, 15);
  fit(s, "model_kxrl4t-c.png", 8.3, 1.3, 4.5, 3.6);
  txt(s, "kxrl4t-c：背中のバックパックの 4 つの留め穴に m5stickc-base、その上に M5StickC", 8.3, 5.0, 4.5, 0.7, { fontSize: 12, color: HEX.accent6, align: "center" });
}

// ======================================================================
// 1. システム構成
// ======================================================================
sectionSlide("システム構成", "開発用 PC（U2004）の irteusgl から ssh・rsync で GPU マシンの walking-kxr-rl を動かす", "01");
{
  const s = content("システム構成図");
  box(s, 0.5, 1.35, 4.1, 4.9, "開発用 PC（U2004）", "", HEX.accent3);
  [["irteusgl", "kxreus のモデル・irtviewer"], ["kxr-rl.l / kxr-train-model.l", "学習の指定・モデル生成"], ["rl/<ジョブ>/", "評価の JSON・動画・関節軌道・学習曲線"], ["docs/kxr_rl_eus/build.sh", "スライド（pptx）"]].forEach(([t, sub], i) => {
    box(s, 0.75, 1.9 + i * 1.05, 3.6, 0.9, t, sub, HEX.dk2, { tfs: 12.5, sfs: 10.5 });
  });
  const H = [["hatori", "RTX 4080 SUPER ×1\ngpu-ledger あり", HEX.accent1, 1.35], ["ina-24（hatori 経由）", "RTX PRO 6000 ×2\nGPU0 だけ使う（GPU1 は他の人）", HEX.accent1, 2.65], ["spark1 / spark2", "DGX Spark ×2\ngpu-ledger なし", HEX.accent4, 3.95]];
  H.forEach(([t, sub, c, y]) => box(s, 7.0, y, 3.0, 1.1, t, sub, c, { tfs: 13, sfs: 10.5 }));
  arrow(s, 4.6, 2.6, 7.0, 1.9, "ssh・rsync", HEX.accent6, { both: true, labw: 1.6 });
  arrow(s, 4.6, 3.2, 7.0, 3.2, "学習・評価の指示", HEX.accent6, { both: true, labw: 1.8 });
  arrow(s, 4.6, 3.8, 7.0, 4.5, "結果を取り寄せ", HEX.accent6, { both: true, labw: 1.8 });
  box(s, 10.3, 1.35, 2.6, 3.7, "各マシンの ~/<base>/", "walking-kxr-rl/\n（uv の venv・train.py・omni_eval.py）\n\nkxreus_assets/urdfs/<R>\nwalking-kxr-rl/robot/mjcf/<R>\n\nkxrrl/<ジョブ>/\ntrain.sh・train.log・state・eval/", HEX.dk2, { tfs: 12, sfs: 10 });
  bullets(s, [
    "マシンは kxr-rl.l の *kxr-rl-hosts* に書く（接続先・踏み台・作業ディレクトリ・使ってよい GPU・gpu-ledger の有無）",
    "gpu-ledger のあるマシンでは学習も評価も台帳に記録して動かし、GPU が使用中なら始めない",
  ], 4.8, 5.45, 8.1, 1.4, 12.5);
}
{
  const s = content("ソフトウェア構成");
  const L = [
    ["EusLisp のロボットモデル", "rcb4robotconfig.l（*kxr-body-config-alist*・背中の M5 の別名）\nkxrmodels.l・kxrbody.l・m5models.l（m5stickc-base・atoms3-base）", HEX.accent3],
    ["学習用モデルの生成（EusLisp）", "kxr-train-model.l → eus2urdf.l（URDF＋STL）・eus2mujoco.l :train t（MJCF）\nhome.json の base_height（立ち姿勢でいちばん低い頂点を床に）", HEX.accent3],
    ["学習を回す（EusLisp）", "kxr-rl.l：status・prepare/push・train・progress・curve・eval・play・finetune・jobs", HEX.accent3],
    ["学習（Python、GPU マシン）", "walking-kxr-rl：train.py（mjlab＋rsl_rl＋PyTorch、MuJoCo Warp で 4096 体を並列）\ntools/omni_eval.py（全方向の評価・動画・関節軌道）", HEX.accent1],
    ["結果を見る（EusLisp）", "kxr-rl-play：関節軌道を EusLisp のモデルに入れて irtviewer で再生・録画（mp4）\nbuild_deck.js（pptxgenjs）でスライド", HEX.accent3],
  ];
  L.forEach(([t, sub, c], i) => {
    const y = 1.25 + i * 1.12;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.6, y, w: 3.2, h: 0.95, rectRadius: 0.08, fill: { color: c }, line: { color: c }, objectName: nm("layer") });
    txt(s, t, 0.7, y, 3.0, 0.95, { fontSize: 14, bold: true, color: "FFFFFF", valign: "middle", align: "center" });
    card(s, 3.95, y, 8.8, 0.95);
    txt(s, sub, 4.1, y + 0.08, 8.5, 0.85, { fontSize: 12, color: HEX.dk1, valign: "middle" });
    if (i < L.length - 1) arrow(s, 2.2, y + 0.95, 2.2, y + 1.12, null, HEX.accent6, { lw: 1.5 });
  });
  txt(s, "緑：EusLisp（kxreus、U2004）　橙：Python（walking-kxr-rl、GPU マシン）", 0.6, 6.85, 9, 0.25, { fontSize: 10.5, color: HEX.accent6 });
}
{
  const s = content("学習用モデルを EusLisp だけで作る（kxr-train-model.l）");
  code(s, [
    "(load \"kxr-train-model.l\")",
    "(kxr-train-model \"kxrl4t\" :from \"kxrl4t-c\")   ; 学習側の名前 kxrl4t、モデルは M5StickC つき",
    "(kxr-train-model-all)                         ; *kxr-train-models* の 12 機種",
    "",
    ";; 書き出すもの",
    ";;  urdfs/<R>/urdf/<R>.urdf, urdfs/<R>/meshes/<link>.stl",
    ";;  walking-kxr-rl/robot/mjcf/<R>/<R>.xml, assets/<link>.stl",
    ";;  walking-kxr-rl/robot/mjcf/<R>/home.json の base_height",
  ].join("\n"), 0.55, 1.25, 7.0, 2.85, 11.5);
  table(s, [
    ["Python 版（build_mjcf.py）と比べて", "結果"],
    ["ボディ・関節の名前と順番", "同じ"],
    ["重さ・重心・慣性・関節の位置と範囲", "同じ（MuJoCo に読み込んで比較、差 0）"],
    ["当たり判定 <link>_collision0・contype", "同じ"],
    ["メッシュ", "同じ形（STL は見た目・当たり判定で共用）"],
    ["URDF", "同じ（マテリアル名の _2 も付かなくなった）"],
    ["base_height", "MuJoCo で立たせた値より 0.1〜0.6 mm 高い（沈み込みの分）"],
    ["12 機種にかかる時間", "1 分 50 秒（U2004 の irteusgl 1 本）"],
  ], 7.8, 1.25, 5.0, [2.6, 2.4], { fs: 10.5 });
  bullets(s, [
    "eus2urdf.l: :package でメッシュを package://<R>/meshes/ で参照、:separate-names t でリンク名に _2 を付けない",
    "eus2mujoco.l: :train t で <freejoint name=\"floating_base\"/>・見た目用（group 2）と当たり判定用（group 3）の geom・assets/・床とアクチュエータなし",
    "kxrmodels.l: 背中の M5 とベースの重さ・重心も胴のリンクに入るようにした（これまでは部品だけ足されて重さは足されていなかった）",
    "立ち姿勢そのものを一から探す measure_home.py（MuJoCo で立たせる）は、新しいロボットのときだけ Python で使う",
  ], 0.55, 4.35, 7.0, 2.6, 12);
}

// ======================================================================
// 2. 使い方
// ======================================================================
sectionSlide("使い方", "irteusgl で (load \"kxr-rl.l\") してから関数を呼ぶ。ジョブは rl/jobs.l に残る", "02");
{
  const s = content("関数");
  table(s, [
    ["関数", "すること"],
    ["(kxr-rl-status [hosts])", "マシンごとの GPU の様子（gpu-ledger status / nvidia-smi）"],
    ["(kxr-rl-prepare name :from model :host h)", "学習用モデルを作って（kxr-train-model）h へ送る"],
    ["(kxr-rl-train id robot :host h :iterations n :preset \"walk\" :env ...)", "学習を始める。GPU が使用中なら始めない（:force は了承を得たときだけ）"],
    ["(kxr-rl-progress id)", "反復数・平均報酬・エピソード長・残り時間"],
    ["(kxr-rl-curve id)", "学習曲線（rl/<id>/curve.csv）"],
    ["(kxr-rl-checkpoints id)", "チェックポイントの一覧"],
    ["(kxr-rl-eval id [:checkpoint c] [:terrain t] [:eval-host h])", "MuJoCo で全方向に歩かせる：達成速度・転倒率・動画・関節軌道を rl/<id>/ へ"],
    ["(kxr-rl-play id [:record dir])", "関節軌道を EusLisp のモデルで irtviewer に再生（録画して mp4）"],
    ["(kxr-rl-finetune from id :iterations n :env ...)", "from の最後のチェックポイントから追加学習（別のマシン・別の preset も可）"],
    ["(kxr-rl-wait id) / (kxr-rl-jobs) / (kxr-rl-ledger h)", "終わるまで待つ / ジョブの一覧 / 台帳の jobs と report"],
  ], 0.55, 1.25, 12.2, [5.4, 6.8], { fs: 11.5, rowH: 0.43 });
}
{
  const s = content("マシンの指定");
  code(s, [
    "(defparameter *kxr-rl-hosts*",
    "  '((:hatori :ssh \"hatori\" :base \"kxr_wireless_sim\" :gpus (0) :ledger t)",
    "    ;; ina-24 の GPU1 は他の人の学習に使っているので使わない",
    "    (:ina24 :ssh \"inaba@10.50.244.119\" :jump \"hatori\"",
    "            :base \"kxr_wireless_sim\" :gpus (0) :ledger t)",
    "    (:spark1 :ssh \"mi@spark1\" :base \"kxr_alt_sim\" :gpus (0)",
    "             :ledger nil :env \"LC_ALL=C.UTF-8\")",
    "    (:spark2 :ssh \"mi@spark2\" :base \"kxr_alt_sim\" :gpus (0)",
    "             :ledger nil :env \"LC_ALL=C.UTF-8\")))",
    "",
    "(kxr-rl-train \"l4t-a\" \"kxrl4t\" :host :ina24 :gpu 0)",
  ].join("\n"), 0.55, 1.25, 6.6, 4.3, 11.5);
  bullets(s, [
    { t: ":ssh・:jump", b: true }, { t: "接続先と踏み台（ssh -J）。鍵で入れること（BatchMode）", lv: 1 },
    { t: ":base", b: true }, { t: "ホームからの作業ディレクトリ。walking-kxr-rl/ と kxreus_assets/ を置く", lv: 1 },
    { t: ":gpus", b: true }, { t: "使ってよい GPU。ここに無い GPU は :gpu で指定しても断る", lv: 1 },
    { t: ":ledger", b: true }, { t: "t なら学習・評価を ~/bin/gpu-ledger run --by $KXR_RL_BY で記録。使用中なら始めない", lv: 1 },
    { t: "学習中の途中確認", b: true }, { t: "学習中の GPU は使用中なので、(kxr-rl-eval id :eval-host :spark1) のように空いているマシンで評価する（チェックポイントは手元経由でコピー）", lv: 1 },
  ], 7.4, 1.25, 5.4, 5.6, 13);
}
{
  const s = content("使ってみたセッション（kxrl4t-c、2026-12-27）");
  code(s, NOTE.session || "(セッションの記録なし)", 0.55, 1.2, 12.2, 5.7, 10.5);
}

// ======================================================================
// 3. 使ってみた結果
// ======================================================================
sectionSlide("使ってみた結果", "背中に M5StickC を載せた kxrl4t-c を hatori で学習し、途中で spark で評価、irtviewer で再生、追加学習", "03");
{
  const s = content("学習曲線（kxr-rl-curve）");
  if (CUR.length) {
    const step = Math.max(1, Math.floor(CUR.length / 80));
    const pts = CUR.filter((r, i) => i % step === 0);
    s.addChart(pres.charts.LINE, [
      { name: "平均報酬", labels: pts.map((r) => String(r[0])), values: pts.map((r) => r[1]) },
    ], { x: 0.55, y: 1.2, w: 7.6, h: 4.2, showTitle: true, title: "平均報酬（l4t-demo1 → 1500 回目から l4t-demo2）", titleFontSize: 13, titleFontFace: "+mn-lt",
      chartColors: [HEX.accent1], lineSize: 2, lineDataSymbol: "none", showLegend: false,
      catAxisLabelFontSize: 9, valAxisLabelFontSize: 10, catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt",
      catAxisLabelColor: HEX.accent6, valAxisLabelColor: HEX.accent6, valGridLine: { color: "E1E6EC", size: 0.5 }, catGridLine: { style: "none" },
      catAxisTitle: "反復", showCatAxisTitle: true, catAxisTitleFontSize: 10, objectName: nm("chart-reward") });
    s.addChart(pres.charts.LINE, [
      { name: "前後・横の速度追従", labels: pts.map((r) => String(r[0])), values: pts.map((r) => r[3]) },
    ], { x: 0.55, y: 5.45, w: 7.6, h: 1.5, showTitle: true, title: "速度追従の報酬（track_linear_velocity）", titleFontSize: 11, titleFontFace: "+mn-lt",
      chartColors: [HEX.accent2], lineSize: 2, lineDataSymbol: "none", showLegend: false, catAxisHidden: true,
      valAxisLabelFontSize: 9, valAxisLabelFontFace: "+mn-lt", valAxisLabelColor: HEX.accent6, valGridLine: { color: "E1E6EC", size: 0.5 }, catGridLine: { style: "none" }, objectName: nm("chart-track") });
  }
  bullets(s, NOTE.curve || [], 8.45, 1.3, 4.35, 5.6, 13);
}
{
  const s = content("学習の途中（700 回目）を別のマシンで評価して再生");
  vid(s, "mj_mid", 0.55, 1.25, 6.0, 4.6, "MuJoCo（spark1 で omni_eval.py）");
  vid(s, "irt_mid", 6.75, 1.25, 6.0, 4.6, "EusLisp の kxrl4t-c モデルで再生（kxr-rl-play）");
  code(s, "(kxr-rl-eval \"l4t-demo1\" :eval-host :spark1)   ; hatori は学習中（使用中）\n(kxr-rl-play \"l4t-demo1\" :record \"rl/l4t-demo1/irt_mid\")", 0.55, 6.05, 12.2, 0.8, 11);
}
{
  const s = content("学習後（1500 回）と追加学習（＋500 回）");
  vid(s, "mj_final", 0.55, 1.2, 4.0, 3.3, "1500 回（MuJoCo）");
  vid(s, "mj_ft", 4.7, 1.2, 4.0, 3.3, "追加学習 ＋500 回（MuJoCo）");
  vid(s, "irt_ft", 8.85, 1.2, 4.0, 3.3, "追加学習（irtviewer で再生）");
  table(s, [
    ["チェックポイント", "前", "後", "左", "右", "左旋回", "右旋回", "転倒"],
    ...[["700 回（途中）", EV.mid], ["1500 回", EV.fin], ["追加学習 ＋500 回", EV.ft]].map(([n, r]) => [n, ...(r ? [f2(r.F), f2(r.B), f2(r.L), f2(r.R), f2(r.TL), f2(r.TR), pc(r.fall)] : ["—", "—", "—", "—", "—", "—", "—"])]),
  ], 0.55, 4.85, 8.2, [2.2, 0.85, 0.85, 0.85, 0.85, 0.85, 0.85, 0.9], { fs: 11 });
  txt(s, `指令（前後・横 ${VCMD ? VCMD.toFixed(3) : "—"} m/s、旋回 0.24 rad/s）に対する達成値（m/s・rad/s）。kxr-rl-eval が表示し、rl/<id>/<tag>.json に残る`, 0.55, 6.45, 8.2, 0.4, { fontSize: 10.5, color: HEX.accent6 });
  bullets(s, NOTE.result || [], 9.0, 4.85, 3.8, 2.1, 11.5);
}

// ======================================================================
// 4. 動画の再生とスライド
// ======================================================================
sectionSlide("結果の再生とスライド", "評価の関節軌道を irtviewer で再生・録画し、build.sh で pptx にする", "04");
{
  const s = content("学習結果の動画の再生（kxr-rl-play）");
  code(s, [
    "(kxr-rl-play \"l4t-demo1\")                 ; 最後に評価した平地の軌道を窓に再生",
    "(kxr-rl-play \"l4t-demo1\" :speed 0.5)      ; ゆっくり",
    "(kxr-rl-play \"rl/l4t-demo1/model_700_qpos.json\" :model \"kxrl4t-c\")",
    "(kxr-rl-play \"l4t-demo2\" :record \"rl/l4t-demo2/irt\" :step 2)",
    "                                            ; 連番画像 → rl/l4t-demo2/irt.mp4",
  ].join("\n"), 0.55, 1.25, 7.4, 2.1, 11.5);
  bullets(s, [
    "omni_eval.py --qpos-out の JSON（関節名・fps・各フレームの胴の位置と向き・関節角 [rad]）を EusLisp で読む（kxr-json-read）",
    "学習側の名前から *kxr-train-models* で EusLisp のモデル（kxrl4t → kxrl4t-c）を選び、関節名で対応させる",
    "カメラは胴を一定の距離・向きで追う（:lra・:uda・:dist）。床は市松模様",
    "録画は窓なしの irtviewer（xvfb でも動く）。ffmpeg で mp4",
    "MuJoCo の動画（omni_eval.py --video）と並べると、同じ歩き方を EusLisp のモデルで確かめられる",
  ], 0.55, 3.6, 7.4, 3.3, 13);
  vid(s, "irt_final", 8.2, 1.3, 4.6, 4.0, "1500 回の歩き方（irtviewer）");
}
{
  const s = content("スライドの作り方");
  code(s, [
    "$ cd ~/kxreus/docs/kxr_rl_eus",
    "$ ./build.sh            # または irteusgl で (kxr-rl-deck)",
    "",
    "# build.sh がすること",
    "#  1. ~/kxreus/rl/<ジョブ>/ の評価の動画・JSON・学習曲線を media/・data/ にコピー",
    "#     （先頭の 1 枚を ffmpeg で表紙の png に）",
    "#  2. node build_deck.js       （pptxgenjs、テーマ・レイアウト・セクション）",
    "#  3. pptx-video-sync          （スライドの動画を一斉再生・ループ）",
  ].join("\n"), 0.55, 1.25, 7.6, 3.2, 11.5);
  bullets(s, [
    "build_deck.js は data/ の JSON・CSV を読んで表とグラフを作る。ジョブを替えるときは build.sh のジョブ名を替える",
    "グラフは PowerPoint の標準のグラフ（学習曲線は curve.csv から）",
    "セッションの記録・所見の文は data/notes.json",
    "確かめ方: soffice で PDF にして pdftoppm で画像にし、目で見る。pptx-video-sync --check で動画のスライドが OK か",
  ], 0.55, 4.7, 7.6, 2.2, 12.5);
  table(s, [
    ["ファイル", "中身"],
    ["build.sh", "media・data を集めて pptx を作る"],
    ["build_deck.js", "スライドの中身"],
    ["media/", "動画（mp4）・表紙（png）・モデル画像"],
    ["data/", "評価の JSON・学習曲線の CSV・notes.json"],
    ["README.md", "kxr-rl.l の使い方"],
  ], 8.45, 1.25, 4.35, [1.6, 2.75], { fs: 11 });
}
{
  const s = content("背中の M5 を載せた学習用モデル（12 機種）");
  table(s, [
    ["学習側の名前", "EusLisp のモデル", "背中", "重さ（前 → 後）"],
    ...(NOTE.models || []),
  ], 0.55, 1.25, 7.8, [1.9, 1.9, 2.1, 1.9], { fs: 11 });
  bullets(s, NOTE.models_note || [], 8.6, 1.3, 4.2, 5.6, 12.5);
}
{
  const s = content("注意と今後");
  bullets(s, NOTE.todo || [], 0.6, 1.3, 12.0, 5.6, 15);
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  const sync = [process.env.HOME + "/.local/bin/pptx-video-sync", process.env.HOME + "/.claude/skills/pptx-video-sync/pptx-video-sync"].find((f) => fs.existsSync(f));
  if (sync) require("child_process").execFileSync(sync, [OUT], { stdio: "inherit" });
  console.log("wrote", OUT);
})();
