// 足元が見えない歩行方策に坂と段差を気づかせる（kxrl2s-50x60 での比較実験）
//   cd ~/kxreus/docs/kxr_terrain_aware; tools/collect.sh; ./build.sh
//   NODE_PATH=<pptxgenjs のある node_modules> SKILL_DIR=<pptx スキル> node build_deck.js [out.pptx]
const pptxgen = require("pptxgenjs");
const fs = require("fs");
const path = require("path");
const { applyTheme } = require(process.env.SKILL_DIR + "/scripts/apply_theme.js");

const W = __dirname;
const OUT = process.argv[2] || path.join(W, "kxr_terrain_aware.pptx");
const M = (f) => path.join(W, "media", f);
const has = (f) => fs.existsSync(M(f));

const THEME = {
  name: "kxr terrain aware",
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
pres.title = "足元が見えない歩行方策に坂と段差を気づかせる";
pres.author = "Masayuki Inaba";
pres.subject = "kxrl2s-50x60: proprioceptive history in the actor and a height scan in the critic, compared on slopes and stairs";
const C = pres.SchemeColor;

// ---------- layouts ----------
const FOOT = "kxreus — 足元が見えない歩行方策に坂と段差を気づかせる（kxrl2s-50x60）";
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
const S = J("summary.json") || { runs: {} };
const NOTE = J("notes.json") || {};
const RUNS = [
  { k: "base", name: "今のまま追加学習", sub: "比べる相手", color: HEX.accent6 },
  { k: "tsB", name: "B: critic に足元の高さ", sub: "方策は今と同じ入力", color: HEX.accent2 },
  { k: "tsAB", name: "A+B: + 方策に履歴 6 ステップ", sub: "方策の入力 101 → 317", color: HEX.accent1 },
];
const TER = [["slope_up", "上り坂"], ["stairs_up", "上り階段"], ["stairs_down", "下り階段"], ["rough", "でこぼこ"], ["flat", "平地"]];
const ev = (r) => (S.runs[r] || {}).evals || {};
const lastK = (r) => Object.keys(ev(r)).map(Number).sort((a, b) => a - b).pop();
const at = (r, k, T, f) => { const e = ev(r)[String(k)]; return e && e[T] ? e[T][f] : null; };
const f2 = (v) => (v === undefined || v === null ? "—" : v.toFixed(2));
const pc = (v) => (v === undefined || v === null ? "—" : Math.round(v * 100) + "%");
// 学習前（m2rough2 の 9997 回目）の値: docs/kxrl2s_series/data/m2
const M2 = (T) => {
  const f = path.join(W, "..", "kxrl2s_series", "data", "m2", T === "flat" ? "sc_kxrl2s-50x60_m2r2bp.json" : `tr_kxrl2s-50x60_m2r2bp_${T}.json`);
  if (!fs.existsSync(f)) return null;
  const d = JSON.parse(fs.readFileSync(f));
  return { fwd: d.segments.find((g) => g.segment === "FORWARD").achieved_mean[0], fall: d.fall_rate_any };
};

// ======================================================================
// 表紙
{
  const s = pres.addSlide({ masterName: "TITLE_DARK" });
  s.addText("足元が見えない歩行方策に、坂と段差を気づかせる", { placeholder: "title" });
  s.addText("kxrl2s-50x60（2 足・脚 6 軸）で、方策に過去の体の動きを、学習の採点役（critic）に足元の高さを与えて比べる\n2026-12-27　walking-kxr-rl（mjlab + rsl_rl PPO）", { placeholder: "body" });
}

// 今の方策は何を見ているか
{
  const s = content("今の方策は足元を見ていない: 坂や段差は「転ばない一つの歩き方」で乗り切っている");
  box(s, 0.6, 1.35, 3.0, 1.9, "入力（101 個）", "関節角 30・関節速度 30\nIMU 角速度 3・重力の向き 3\n速度指令 3・歩行位相 2\n前回の指令 30", HEX.accent3, { sfs: 12 });
  arrow(s, 3.65, 2.3, 4.55, 2.3, "その瞬間だけ", HEX.accent6, { labw: 1.4 });
  box(s, 4.6, 1.35, 2.7, 1.9, "MLP", "256 → 128 → 64\n記憶なし\n（M5 で 3 ms）", HEX.accent1, { sfs: 12 });
  arrow(s, 7.35, 2.3, 8.25, 2.3, "50 Hz", HEX.accent6, { labw: 1.0 });
  box(s, 8.3, 1.35, 2.3, 1.9, "関節の目標角 30", "RCB-4 のサーボへ", HEX.accent3, { sfs: 12 });
  card(s, 10.85, 1.35, 1.95, 1.9, "FBEDEC");
  txt(s, "入っていないもの", 10.95, 1.45, 1.8, 0.35, { fontSize: 13, bold: true, color: HEX.accent5 });
  txt(s, "・足元の高さ\n・過去の動き\n（学習のときも critic に高さなし）", 10.95, 1.85, 1.8, 1.7, { fontSize: 12, color: HEX.accent5 });
  const rows = [["kxrl2s-50x60（地形の学習 5000 回後）", "上り坂", "上り階段", "下り階段", "でこぼこ"]];
  rows.push(["前進の速さ（指令 0.24 m/s）", ...["slope_up", "stairs_up", "stairs_down", "rough"].map((T) => f2((M2(T) || {}).fwd))]);
  rows.push(["転倒率（16 台・難しさ 0.8）", ...["slope_up", "stairs_up", "stairs_down", "rough"].map((T) => pc((M2(T) || {}).fall))]);
  table(s, rows, 0.6, 3.75, 7.6, [3.2, 1.1, 1.1, 1.1, 1.1], { fs: 12 });
  bullets(s, [
    "坂を上るとき、体が傾いたことは IMU の重力の向きでその瞬間はわかる。でも「ずっと傾いている = 坂」「足が早く当たった = 段」は、一瞬の値だけでは区別しにくい",
    "地形の難しさ（10 段階）で 50x60 は 3.9 段目で伸び悩み。上り坂は 0.04 m/s しか進まない",
    "同じ脚でも、坂では体を前に倒す・段では足を高く上げる、と歩き方を変えてほしい",
  ], 8.5, 3.7, 4.4, 3.2, 12.5);
}

// システム構成図
{
  const s = content("システム構成: 学習のときだけ critic が足元を見て、方策は過去の体の動きから推し量る");
  // 左: シミュレーション
  card(s, 0.45, 1.25, 4.15, 5.65, "EEF5FB");
  txt(s, "シミュレーション（4096 台並列）", 0.6, 1.33, 3.9, 0.35, { fontSize: 13, bold: true, color: HEX.accent2 });
  box(s, 0.65, 1.8, 3.75, 1.15, "地形の生成（10 段階）", "上り坂 25%・上り階段 25%・下り階段 20%・でこぼこ（段差 3.5 cm・坂 0.33）", HEX.accent2, { sfs: 10.5 });
  box(s, 0.65, 3.15, 3.75, 1.2, "B: 足元の高さ（学習時だけ）", "胴の下 0.40 × 0.24 m を 4 cm 間隔、7 × 11 = 77 点の光線で測る", HEX.accent2, { sfs: 10.5, fill: "FFFFFF" });
  box(s, 0.65, 4.55, 3.75, 1.0, "足の高さ・接地・接触力", "（今までどおり critic だけ）", HEX.accent2, { sfs: 10.5 });
  box(s, 0.65, 5.75, 3.75, 0.95, "ロボット kxrl2s-50x60", "関節 30・IMU・リュックの AtomS3", HEX.accent3, { sfs: 10.5 });
  // 中: critic と actor
  box(s, 5.05, 1.8, 3.2, 1.6, "Critic（採点役）", "入力 116 + 高さ 77 = 193\n→ この先の報酬の見込み", HEX.accent4, { sfs: 11.5 });
  box(s, 5.05, 4.2, 3.2, 2.5, "Actor（方策）", "今の入力 101\n+ A: 直前 6 ステップの\n角速度 3・重力 3・関節角 30\n（6 × 36 = 216）\n= 317 → MLP → 30", HEX.accent1, { sfs: 11.5 });
  arrow(s, 4.42, 3.75, 5.02, 2.9, "", HEX.accent2);
  arrow(s, 4.42, 5.05, 5.02, 2.95, "", HEX.accent2, { dash: "dash" });
  arrow(s, 4.42, 6.2, 5.02, 5.6, "", HEX.accent3);
  arrow(s, 6.65, 3.45, 6.65, 4.15, "PPO の更新", HEX.accent4, { labw: 1.3, dx: 0.75, dy: 0.35 });
  // 右: 実機
  card(s, 8.7, 1.25, 4.2, 5.65, "FDF1E8");
  txt(s, "実機（M5 の上・30〜50 Hz）", 8.85, 1.33, 3.9, 0.35, { fontSize: 13, bold: true, color: HEX.accent1 });
  box(s, 8.9, 1.8, 3.8, 1.05, "RCB-4 + IMU", "サーボ角・角速度・重力の向き", HEX.accent3, { sfs: 10.5 });
  box(s, 8.9, 3.05, 3.8, 1.15, "履歴のリングバッファ", "36 個 × 6 ステップ（0.12 秒分）を\nファームに追加", HEX.accent1, { sfs: 10.5, fill: "FFFFFF" });
  box(s, 8.9, 4.4, 3.8, 1.15, "int16 の MLP（.bin）", "Actor だけを書き出す\nCritic と高さの計測は持っていかない", HEX.accent1, { sfs: 10.5 });
  box(s, 8.9, 5.75, 3.8, 0.95, "関節の目標角 → RCB-4", "センサーの追加なし", HEX.accent3, { sfs: 10.5 });
  arrow(s, 8.3, 5.45, 8.85, 5.0, "書き出し", HEX.accent1, { labw: 1.0, dy: -0.05 });
  arrow(s, 10.8, 2.88, 10.8, 3.02, "", HEX.accent6);
  arrow(s, 10.8, 4.23, 10.8, 4.37, "", HEX.accent6);
  arrow(s, 10.8, 5.58, 10.8, 5.72, "", HEX.accent6);
}

// 重みの引き継ぎ
// この結果の学習で使った衝突形状
{
  const s = content("この結果の衝突形状: リンクごとに 1 つの凸包（すき間まで埋まる）");
  vid(s, "col_kxrl2s-50x60", 0.45, 1.2, 8.3, 4.9, "左 = 見た目、中 = リンクごとの凸包（この結果の学習）、右 = 部品ごとの凸包（今夜からの学習）。赤 = 1 mm より深いめり込み、橙 = 立った姿勢で重なっていて当たり判定から外していた組");
  bullets(s, [
    "MuJoCo はメッシュの当たり判定を凸包で取る。eus2mujoco.l がリンクの全部品を 1 つの STL にまとめていたので、サーボと金具のすき間まで埋まった形になっていた",
    "そのため、股・腕の付け根のように胴体と重なる組は当たり判定から外していた（立った姿勢で重なるため）",
    "このスライドの 7 機種の結果は、すべてこのリンクごとの凸包のモデル",
    "今夜からは部品ごとの凸包（kxrl2s 系 192 個）で、全部の部品の組を当たり判定の対象にし、1 mm より深いめり込みだけを衝突として学習し直す",
  ], 8.95, 1.2, 4.0, 5.6, 12.5);
}

{
  const s = content("前の重みから始める: 増えた入力の重みを 0 にして、最初は今の方策とまったく同じに動かす");
  // 第 1 層の図
  const x0 = 0.8, y0 = 1.7, cw = 7.0 / 317 * 4, ch = 3.4;
  s.addShape(pres.shapes.RECTANGLE, { x: x0, y: y0, w: 101 * cw * 0.25, h: ch, fill: { color: HEX.accent3 }, line: { color: HEX.accent3 }, objectName: nm("w-old") });
  s.addShape(pres.shapes.RECTANGLE, { x: x0 + 101 * cw * 0.25, y: y0, w: 216 * cw * 0.25, h: ch, fill: { color: "FFFFFF" }, line: { color: HEX.accent1, width: 2, dashType: "dash" }, objectName: nm("w-new") });
  txt(s, "今までの 101 列\n（学習済みの重み）", x0, y0 + ch + 0.1, 2.8, 0.6, { fontSize: 12, color: HEX.accent3, bold: true });
  txt(s, "増えた 216 列 = 0\n（履歴 6 ステップ分）", x0 + 101 * cw * 0.25, y0 + ch + 0.1, 5.9, 0.6, { fontSize: 12, color: HEX.accent1, bold: true, align: "center" });
  txt(s, "第 1 層 256 行", x0 - 0.05, y0 - 0.42, 3, 0.35, { fontSize: 12, color: HEX.dk2 });
  txt(s, "0", x0 + 101 * cw * 0.25, y0 + ch / 2 - 0.4, 216 * cw * 0.25, 0.8, { fontSize: 44, bold: true, color: HEX.accent1, align: "center", valign: "middle" });
  bullets(s, [
    "tools/widen_ckpt.py: 第 1 層の新しい列を 0、入力の正規化は平均 0・分散 1、Adam の記憶も 0 で広げる。critic も 116 → 193 に同じように広げる",
    "新しい入力は actor / critic の観測の最後に足すので、今までの 101 個の並びは変わらない（env_cfgs.py の $KXR_ACTOR_HIST=6, $KXR_CRITIC_HEIGHT=1。どちらも既定は入れない）",
    "広げた直後の方策は m2rough2 の 9997 回目と同じ動き。そこから 3 本とも同じ地形・同じ報酬・同じ回数（3000 回）だけ学習して、違いが入力だけになるようにした",
  ], 8.3, 1.4, 4.6, 5.4, 13);
}

// 実験の条件
{
  const s = content("比べる 3 つ: 同じところから、同じ地形と報酬で 3000 回");
  const rows = [["", "方策（actor）の入力", "critic の入力", "ホスト"]];
  rows.push(["今のまま追加学習", "101（今と同じ）", "116（今と同じ）", "hatori RTX 4080 SUPER"]);
  rows.push(["B: critic に足元の高さ", "101（今と同じ）", "116 + 高さ 77 = 193", "hatori"]);
  rows.push(["A+B: + 方策に履歴", "101 + 履歴 216 = 317", "193", "ina-24 RTX PRO 6000（GPU0）"]);
  table(s, rows, 0.6, 1.35, 12.1, [3.0, 3.4, 3.0, 2.7], { fs: 13 });
  bullets(s, [
    "始め: m2rough2 の model_9997.pt（平地で交互に歩く 5000 回 + 地形 5000 回）。リュックの AtomS3 と台つき",
    "地形: 上り坂 25%・上り階段 25%（段 3.5 cm・踏面 12 cm）・下り階段 20%・でこぼこ 4 cm・坂 0.33、10 段階の難しさ。転ばず 1/4 区画より先へ進めば上の段へ",
    "報酬: 速度の追従・進んだ距離（1.0）・歩幅（2.0）・姿勢（0.3 倍）。全方向の指令 ±0.3 m/s（どれも今の地形学習と同じ）",
    "評価: 500 回ごとに、難しさ 0.8 の上り坂・上り階段・下り階段・でこぼこで 16 台、前進 0.24 m/s の指令で 3 秒の後半の平均速度と転倒率。平地は自己衝突ありで全方向",
  ], 0.6, 3.35, 12.1, 3.5, 14);
}

// 地形レベルの伸び
{
  const s = content("学習中の地形の段（10 段階）: どこまで難しい地形に進めたか");
  const xs = []; for (let i = 0; i <= 3000; i += 250) xs.push(i);
  const pick = (c, x) => { if (!c || !c.length) return null; let b = c[0]; c.forEach((p) => { if (Math.abs(p[0] - x) < Math.abs(b[0] - x)) b = p; }); return Math.abs(b[0] - x) <= 150 ? b[1] : null; };
  const series = RUNS.filter((r) => (S.runs[r.k] || {}).curve && S.runs[r.k].curve.length).map((r) => ({ name: r.name, labels: xs.map(String), values: xs.map((x) => pick(S.runs[r.k].curve, x)) }));
  if (series.length) {
    s.addChart(pres.charts.LINE, series, {
      x: 0.5, y: 1.25, w: 8.0, h: 5.6, chartColors: RUNS.filter((r) => (S.runs[r.k] || {}).curve && S.runs[r.k].curve.length).map((r) => r.color),
      lineSize: 2.5, lineDataSymbol: "circle", lineDataSymbolSize: 6,
      showLegend: true, legendPos: "b", legendFontSize: 12, legendFontFace: "+mn-lt",
      showCatAxisTitle: true, catAxisTitle: "追加学習の回数", catAxisTitleFontSize: 12, catAxisLabelFontSize: 11, catAxisLabelFontFace: "+mn-lt", catAxisTitleFontFace: "+mn-lt",
      showValAxisTitle: true, valAxisTitle: "地形の段（平均）", valAxisTitleFontSize: 12, valAxisLabelFontSize: 11, valAxisLabelFontFace: "+mn-lt", valAxisTitleFontFace: "+mn-lt",
      valAxisMinVal: 2, valAxisMaxVal: 8, valGridLine: { color: "D9DEE5", size: 0.5 }, catGridLine: { style: "none" },
      objectName: nm("chart-level"),
    });
  } else txt(s, "（学習ログがまだない）", 0.6, 1.4, 6, 0.4, { color: HEX.accent5 });
  bullets(s, NOTE.level || ["（結果を集めたあとに書く）"], 8.8, 1.35, 4.1, 5.5, 13);
}

// 地形ごとの結果
{
  const s = content("3000 回後の地形ごとの結果（難しさ 0.8・16 台）");
  const rows = [["", ...TER.map((t) => t[1])]];
  // 学習前は同じ地形の設定で測り直した値（tools/pre_eval.sh → data/raw/{sc,tr}_<R>_pre*.json）があるときだけ
  const PJ = (f) => { const q = path.join(W, "data", "raw", f); return fs.existsSync(q) ? JSON.parse(fs.readFileSync(q)) : null; };
  const pre = (T) => { const d = PJ(T === "flat" ? `sc_kxrl2s-50x60_pre.json` : `tr_kxrl2s-50x60_pre_${T}.json`); return d ? { fwd: d.segments.find((g) => g.segment === "FORWARD").achieved_mean[0], fall: d.fall_rate_any } : null; };
  if (pre("slope_up")) rows.push(["学習前（rough-bp1）", ...TER.map((t) => { const m = pre(t[0]); return m ? `${f2(m.fwd)} / ${pc(m.fall)}` : "—"; })]);
  RUNS.forEach((r) => { const k = lastK(r.k); rows.push([r.name + (k ? `（+${k}）` : ""), ...TER.map((t) => (k ? `${f2(at(r.k, k, t[0], "fwd"))} / ${pc(at(r.k, k, t[0], "fall"))}` : "—"))]); });
  table(s, rows, 0.6, 1.3, 12.1, [3.6, 1.7, 1.7, 1.7, 1.7, 1.7], { fs: 13 });
  txt(s, "各欄 = 前進の速さ m/s / 転倒率。平地は自己衝突ありの全方向評価の前進と転倒。グラフの線: 灰 = 今のまま、青 = B、橙 = A+B", 0.6, 3.55, 12, 0.3, { fontSize: 11, color: HEX.accent6 });
  // 500 回ごとの上り坂・上り階段の転倒率
  const ks = [500, 1000, 1500, 2000, 2500, 3000];
  const ch = (T, x, title, fld = "fwd") => {
    const ser = RUNS.filter((r) => lastK(r.k)).map((r) => ({ name: r.name, labels: ks.map(String), values: ks.map((k) => { const v = at(r.k, k, T, fld); return v === null ? null : (fld === "fall" ? Math.round(v * 100) : v); }) }));
    if (!ser.length) return;
    s.addChart(pres.charts.LINE, ser, {
      x, y: 3.9, w: 6.0, h: 3.05, chartColors: RUNS.filter((r) => lastK(r.k)).map((r) => r.color), lineSize: 2, lineDataSymbolSize: 5,
      showTitle: true, title, titleFontSize: 12, titleFontFace: "+mn-lt", showLegend: false,
      catAxisLabelFontSize: 10, valAxisLabelFontSize: 10, catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt",
      valAxisMinVal: 0, valGridLine: { color: "D9DEE5", size: 0.5 }, catGridLine: { style: "none" }, objectName: nm("chart-" + T + fld),
    });
  };
  ch("slope_up", 0.5, "上り坂の転倒率 %（500 回ごと）", "fall");
  ch("slope_up", 6.75, "上り坂の前進の速さ m/s（500 回ごと）");
}

// 動画
{
  const s = content("動画: 同じ上り坂・上り階段で、今のまま（左）と A+B（右）");
  vid(s, "cmp_slope_up", 0.5, 1.25, 6.1, 4.3, "上り坂（難しさ 0.8）: 左 = 今のまま追加学習、右 = A+B");
  vid(s, "cmp_stairs_up", 6.75, 1.25, 6.1, 4.3, "上り階段（難しさ 0.8）: 左 = 今のまま追加学習、右 = A+B");
  bullets(s, NOTE.video || ["（結果を集めたあとに書く）"], 0.6, 5.75, 12.1, 1.2, 13);
}


// ---------- 7 機種での A+B（リンクごとの凸包のモデル） ----------
const ROBOTS7 = ["kxrl2s-40x50", "kxrl2s-50x60", "kxrl2s", "kxrl2s-50x80", "kxrl2s-40x80", "kxrl2s-60x80", "kxrl2s-70x100"];
const RAW = (f) => { const q = path.join(W, "data", "raw", f); return fs.existsSync(q) ? JSON.parse(fs.readFileSync(q)) : null; };
const fwdFall = (d) => (d ? { fwd: d.segments.find((g) => g.segment === "FORWARD").achieved_mean[0], fall: d.fall_rate_any } : null);
const lvl = (R) => { const q = path.join(W, "data", "raw", `${R}_tsAB.log`); if (!fs.existsSync(q)) return null; const m = [...fs.readFileSync(q, "latin1").matchAll(/Curriculum\/terrain_levels: ([0-9.]+)/g)]; return m.length ? Number(m[m.length - 1][1]) : null; };
const ROB_DONE = ROBOTS7.filter((R) => RAW(`tr_${R}_tsAB_3000_slope_up.json`));
if (ROB_DONE.length > 1) {
  const s = content(`${ROB_DONE.length} 機種で A+B: 学習前 → 3000 回後の転倒率（括弧は前進 m/s）`);
  const T4 = [["slope_up", "上り坂"], ["stairs_up", "上り階段"], ["stairs_down", "下り階段"], ["rough", "でこぼこ"]];
  const rows = [["機種", "地形の段", ...T4.map((t) => t[1])]];
  ROBOTS7.forEach((R) => {
    const done = ROB_DONE.includes(R);
    rows.push([R, done ? (lvl(R) || 0).toFixed(2) : "学習中", ...T4.map(([T]) => {
      const a = fwdFall(RAW(`tr_${R}_pre_${T}.json`)), b = done ? fwdFall(RAW(`tr_${R}_tsAB_3000_${T}.json`)) : null;
      if (!a && !b) return "—";
      return `${a ? pc(a.fall) : "—"} → ${b ? pc(b.fall) : "…"}${b ? `（${f2(b.fwd)}）` : ""}`;
    })]);
  });
  table(s, rows, 0.5, 1.25, 12.3, [2.0, 1.3, 2.25, 2.25, 2.25, 2.25], { fs: 12.5 });
  txt(s, "学習前 = rough-bp1（m2rough2 の 9997 回目）を同じ地形の設定で測り直した値。難しさ 0.8・16 台。地形の段 = A+B の学習の最後の値（10 段階）。どれもリンクごとの凸包の衝突形状のモデルでの結果", 0.5, 5.15, 12.3, 0.5, { fontSize: 11, color: HEX.accent6 });
  bullets(s, NOTE.robots7 || [], 0.5, 5.7, 12.3, 1.3, 13);
}
for (const [T, name] of [["slope_up", "上り坂"], ["stairs_up", "上り階段"]]) {
  const have = ROBOTS7.filter((R) => fs.existsSync(M(`${R}_tsAB_${T}.mp4`)) && fs.existsSync(M(`${R}_tsAB_${T}.png`)));
  if (have.length < 2) continue;
  const s = content(`動画: A+B のあとの${name}（${have.length} 機種、難しさ 0.8、リンクごとの凸包）`);
  const cols = 4, w = 3.05, h = 2.75;
  have.slice(0, 8).forEach((R, i) => vid(s, `${R}_tsAB_${T}`, 0.45 + (i % cols) * 3.13, 1.2 + Math.floor(i / cols) * 2.95, w, h, R));
}

// M5 に載せるとき
{
  const s = content("M5 に載せるとき: 入力が 3 倍になるが、センサーの追加はいらない");
  const rows = [["", "今の方策", "A+B の方策"]];
  rows.push(["入力", "101", "317（+ 履歴 6 × 36）"]);
  rows.push(["重みの数", "68,736", "124,032"]);
  rows.push(["int16 の .bin", "約 135 KB", "約 245 KB"]);
  rows.push(["推論（SRAM, 見積り）", "3.0 ms", "約 5 ms"]);
  rows.push(["ファームの変更", "—", "36 個 × 6 ステップのリングバッファ"]);
  table(s, rows, 0.6, 1.35, 7.2, [2.4, 2.0, 2.8], { fs: 13 });
  bullets(s, [
    "critic と足元の高さの計測は学習のときだけ使う。実機の .bin は actor だけ",
    "M5StickC（ESP32, SRAM 520 KB）では 245 KB の重みを SRAM に置けるかがきわどい。足りなければ履歴を 3 ステップ（入力 209・約 190 KB）にするか、flash から読む（約 3 倍遅い）",
    "AtomS3（ESP32-S3）は PSRAM なし版でも SRAM 512 KB。50 Hz（20 ms）の中で 5 ms は収まる",
    "履歴の並びは学習と同じ（古い順、ステップごとに角速度 3・重力 3・関節角 30）。tools/export_policy_upload.py の meta に履歴の長さを書いて、ファームが確かめるようにする",
  ], 8.1, 1.35, 4.8, 5.5, 12.5);
}

// まとめ
{
  const s = content("まとめと次");
  bullets(s, NOTE.summary || ["（結果を集めたあとに書く）"], 0.6, 1.3, 12.1, 5.6, 15);
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  const sync = [process.env.HOME + "/.local/bin/pptx-video-sync", process.env.HOME + "/.claude/skills/pptx-video-sync/pptx-video-sync"].find((f) => fs.existsSync(f));
  if (sync) require("child_process").execFileSync(sync, [OUT], { stdio: "inherit" });
  console.log("wrote", OUT);
})();
