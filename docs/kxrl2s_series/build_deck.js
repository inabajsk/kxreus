// kxrl2s シリーズ: 足平を替えたロボットを EusLisp から 2 通り (ロボット上 / PC 上の方策) で動かす
//   cd ~/kxreus/docs/kxrl2s_series
//   NODE_PATH=<pptxgenjs のある node_modules> SKILL_DIR=<pptx スキル> node build_deck.js [out.pptx]
const pptxgen = require("pptxgenjs");
const fs = require("fs");
const path = require("path");
const { applyTheme } = require(process.env.SKILL_DIR + "/scripts/apply_theme.js");

const W = __dirname;
const OUT = process.argv[2] || path.join(W, "kxrl2s_series.pptx");
const M = (f) => path.join(W, "media", f);
const has = (f) => fs.existsSync(M(f));

const THEME = {
  name: "kxrl2s series",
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
pres.title = "kxrl2s シリーズ: 足平を替えたロボットを EusLisp から動かす";
pres.author = "Masayuki Inaba";
pres.subject = "kxrl2s series: sole variants (kxrsoles.l), omni-walk RL, ESP-NOW on-board vs PC-side policy from EusLisp";
const C = pres.SchemeColor;

// ---------- layouts ----------
const FOOT = "kxreus — kxrl2s シリーズ（足平の派生・EusLisp からの 2 通りの動かし方）";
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
  const a = d.selfcol_all || [];
  return { F: S.FORWARD[0], B: S.BACKWARD[0], L: S.LEFT[1], R: S.RIGHT[1], TL: S["TURN LEFT"][2], TR: S["TURN RIGHT"][2],
    fall: d.fall_rate_any, contact: a.length ? a.filter((x) => x < 0).length / a.length : 0 };
}
const RES = {
  base: summ(J("sc_kxrl2s_ft7.json")),
  z60: summ(J("sc_kxrl2s-60x80_zeroshot.json")), f60: summ(J("sc_kxrl2s-60x80_ft2.json")),
  z70: summ(J("sc_kxrl2s-70x100_zeroshot.json")),
  c60: summ(J("sc_kxrl2s-60x80_ft.json")), c70: summ(J("sc_kxrl2s-70x100_ft.json")), f70: summ(J("sc_kxrl2s-70x100_ft2.json")),
  o60: summ(J("sc_kxrl2s-60x80_zeroshot_oldhome.json")), o70: summ(J("sc_kxrl2s-70x100_zeroshot_oldhome.json")),
};
const f2 = (v) => (v === undefined || v === null ? "—" : (v >= 0 ? "+" : "") + v.toFixed(2));
const pc = (v) => (v === undefined || v === null ? "—" : Math.round(v * 100) + "%");
const VAR = J("variants.json") || {};

// ======================================================================
// 表紙
// ======================================================================
section("はじめに");
{
  const s = pres.addSlide({ masterName: "TITLE_DARK", sectionTitle: curSection });
  s.addText("kxrl2s シリーズ\n足平を替えたロボットを EusLisp から動かす", { placeholder: "title" });
  s.addText("kxrsoles.l の足平で kxrl2s-60x80 と kxrl2s-70x100 を作り、全方向歩行を学習する ／ " +
    "方策をロボットの AtomS3 で動かす構成と、PC の EusLisp で動かす構成を同じプログラムで試す", { placeholder: "body" });
  ["kxrl2s", "kxrl2s-60x80", "kxrl2s-70x100"].forEach((r, i) => {
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.8 + i * 2.2, y: 5.55, w: 2.0, h: 1.55, rectRadius: 0.1, fill: { color: "FFFFFF" }, line: { color: "FFFFFF" }, objectName: nm("cover-bg") });
    fit(s, `model_${r}.png`, 0.85 + i * 2.2, 5.6, 1.15, 1.45);
    txt(s, r.replace("kxrl2s-", "kxrl2s-\n"), 1.95 + i * 2.2, 5.9, 0.85, 0.8, { fontSize: 11, bold: true, color: HEX.accent3 });
  });
}
{
  const s = content("このスライドの内容");
  const S = [
    ["1. 2 通りのシステム構成", HEX.accent4, ["A: 方策はロボットの AtomS3（50 Hz）。PC は歩行指令だけ", "B: 方策は PC の EusLisp。ロボットは観測を送り、行動を受け取る", "どちらも PC の USB に AtomS3 / ATOM Echo（pc_bridge）を挿して ESP-NOW"]],
    ["2. EusLisp プログラム", HEX.accent1, ["euslisp/kxrl2s-espnow.l 1 本で A・B とも", "(kxrl2s-walk 0.15 0 0 :mode :pc) のように切り替え", "B では観測の関節角で irtviewer のモデルも動く"]],
    ["3. 足平の派生と学習", HEX.accent3, ["kxrsoles.l の 60x80・70x100 の足平に交換したモデル", "標準 kxrl2s の方策から追加学習（ina-24 GPU1）", "MuJoCo と irtviewer の動画、M5 用 .bin も配布"]],
  ];
  S.forEach((c, i) => {
    const x = 0.55 + i * 4.12;
    card(s, x, 1.3, 3.95, 3.0, "F4F6F9");
    pill(s, c[0], x + 0.25, 1.5, 3.45, c[1], { h: 0.45, fs: 15 });
    bullets(s, c[2], x + 0.25, 2.15, 3.5, 2.1, 13.5);
  });
  fit(s, "soles3.png", 0.55, 4.55, 6.2, 2.3);
  txt(s, "左から KXR 純正足平（約 67×107 mm）、60×80 mm、70×100 mm（kxrsoles.l の kxr-small-sole）", 6.95, 4.75, 5.8, 0.8, { fontSize: 13, color: HEX.dk2 });
  txt(s, "置き場所: m5stack/atoms3_m5stickv_kxrl2s/（ファーム・EusLisp・方策）、kxrl2s-variants.l（モデル）、" +
    "docs/kxrl2s_series/（このスライドと素材の作り方）", 6.95, 5.55, 5.8, 1.2, { fontSize: 12, color: HEX.accent6 });
}

// ======================================================================
// 1. システム構成
// ======================================================================
sectionSlide("システム構成", "PC の USB に挿した pc_bridge とロボットの AtomS3 を ESP-NOW でつなぐ。方策をどちらで計算するかで 2 通り", "01");
// 共通の構成図: 左から PC / pc_bridge / ロボット AtomS3 / RCB-4・サーボ
function sysDiagram(s, which) {
  const y = 1.45, h = 1.8;
  const pcSub = which === "A" ? "irteusgl\neuslisp/kxrl2s-espnow.l\n歩行指令 vx vy wz と\n立つ・止まる・座る" : "irteusgl\neuslisp/kxrl2s-espnow.l\n方策 MLP 101→256→128→64→30\n（0.5 ms/回）";
  const robSub = which === "A" ? "atoms3/ ファーム\n方策 MLP を 50 Hz で計算\nIMU・歩行位相・関節リミット" : "atoms3/ ファーム\n観測を作って送り、PC の行動で\nサーボを動かす（IMU・位相・リミット）";
  box(s, 0.45, y, 2.8, h, "PC（EusLisp）", pcSub, HEX.accent1, { sfs: 11.5 });
  box(s, 4.15, y, 2.3, h, "pc_bridge", "AtomS3 または ATOM Echo\npc_bridge/ ファーム\nkxrl2s* を自動で探して\nペアリング（全チャネル）", HEX.accent4, { sfs: 11.5 });
  box(s, 7.55, y, 2.8, h, "ロボットの AtomS3", robSub, HEX.accent3, { sfs: 11.5 });
  box(s, 11.1, y, 1.8, h, "RCB-4", "サーボ 30 軸\n（グリッパ・頭は\n未配線）", HEX.accent6, { sfs: 11.5 });
  arrow(s, 3.25, y + 0.8, 4.15, y + 0.8, "USB", HEX.accent6, { labw: 0.8 });
  arrow(s, 6.45, y + 0.8, 7.55, y + 0.8, "ESP-NOW", HEX.accent4, { both: true, labw: 1.05, lfs: 10 });
  arrow(s, 10.35, y + 0.8, 11.1, y + 0.8, "UART", HEX.accent6, { labw: 0.75 });
  return y + h;
}
{
  const s = content("構成 A：方策をロボットの AtomS3 で動かす");
  const yb = sysDiagram(s, "A");
  // 流れ
  arrow(s, 1.85, yb + 0.45, 8.95, yb + 0.45, "CMD（9 バイトの指令）10 Hz：RISE / RUN vx vy wz / HOLD / SIT", HEX.accent1, { labw: 6.2, dy: -0.02 });
  arrow(s, 8.95, yb + 1.05, 1.85, yb + 1.05, "TELEM（34 バイト）：状態・指令の受け取り値・ループ時間", HEX.accent3, { labw: 6.2, dy: -0.02 });
  bullets(s, [
    { t: "方策はロボットに入っているもの（ファーム同梱、またはスマホのページからアップロードした .bin）", b: true },
    "方策の計算は無線を通らないので、通信が多少遅れても歩き方は乱れない。指令が途絶えるとロボットは止まる",
    "ブリッジなしで USB 直結もできる（:via :usb）。同じ 9 バイトの指令を USB で送り、テレメトリを USB で受け取る",
    "スマホのページと同時に使える（最後に指令を送った側が操縦者）",
  ], 0.55, yb + 1.45, 12.2, 1.9, 14);
}
{
  const s = content("構成 B：方策を PC の EusLisp で動かす");
  const yb = sysDiagram(s, "B");
  arrow(s, 8.95, yb + 0.4, 1.85, yb + 0.4, "OBS 観測 101 次元（int16 ×1000）毎制御周期 50 Hz", HEX.accent3, { labw: 6.2, dy: -0.02 });
  arrow(s, 1.85, yb + 0.95, 8.95, yb + 0.95, "ACT 行動 30 次元を 12 ms 以内に返す ＋ CLAIM 10 Hz ＋ CMD", HEX.accent1, { labw: 6.2, dy: -0.02 });
  bullets(s, [
    { t: "PC が方策を計算するので、方策の差し替え・比較・記録が PC 上ですぐできる（ロボットへのアップロード不要）", b: true },
    "観測の関節角（home からの差）で irtviewer のモデルが実機と同じ姿勢に動く",
    "安全側: PC の返事が 5 周期（100 ms）途切れるとロボットは自分の方策に戻る。CLAIM が 300 ms 来なければ PC の制御を解除",
    "サーボ出力・IMU・歩行位相・関節リミット・立ち上がり/座りはロボット側のまま",
  ], 0.55, yb + 1.45, 12.2, 1.9, 14);
}
{
  const s = content("A と B の違い");
  table(s, [
    ["", "A：ロボット上で実行（:onboard）", "B：PC 上で実行（:pc）"],
    ["方策を計算する場所", "ロボットの AtomS3（ESP32-S3, int16 重み）", "PC の EusLisp（kxrl2s-policy, 0.5 ms/回）"],
    ["無線で流れるもの", "指令 9 バイト 10 Hz ＋ テレメトリ", "観測 207 バイト ＋ 行動 65 バイトを 50 Hz で往復"],
    ["方策の差し替え", "スマホのページから .bin をアップロード", "(kxrl2s-init :policy \"x.bin\") で即座に"],
    ["無線が切れたら", "ロボットは止まる（指令が途絶える）", "100 ms でロボットの方策に戻り、そのあと止まる"],
    ["EusLisp に見えるもの", "状態・指令の受け取り値・ループ時間", "上に加えて観測（関節角・姿勢・角速度）"],
    ["経路", "pc_bridge 経由、または USB 直結", "pc_bridge 経由のみ"],
    ["向いている使い方", "普段の操縦、デモ、長時間", "方策の比較・記録、PC 側での方策開発"],
  ], 0.55, 1.3, 12.2, [2.6, 4.8, 4.8], { fs: 13, rowH: 0.62 });
}
{
  const s = content("どこに何を置くか");
  table(s, [
    ["置く場所", "フォルダ（m5stack/atoms3_m5stickv_kxrl2s/ の下）", "プログラム", "書き込み・起動"],
    ["ロボットの AtomS3", "atoms3/", "ファーム（方策・ESP-NOW・スマホのページ）", "./flash.sh /dev/ttyACM0"],
    ["PC の USB の AtomS3", "pc_bridge/（env atoms3）", "ESP-NOW ブリッジ", "./flash.sh bridge /dev/ttyACM0"],
    ["PC の USB の ATOM Echo", "pc_bridge/（env echo）", "同上（Echo 版）", "./flash.sh echo /dev/ttyUSB0"],
    ["PC（EusLisp）", "euslisp/kxrl2s-espnow.l", "構成 A・B の両方", "irteusgl euslisp/kxrl2s-espnow.l"],
    ["PC（Python, 参考）", "tools/pc_policy.py", "構成 B の Python 版", "uv run ... tools/pc_policy.py"],
    ["方策（配布）", "downloadable_policies/<名前>/", ".bin（M5 アップロード形式）", "スマホのページ／EusLisp が読む"],
    ["仕様", "spec/<名前>/", "deploy_spec.json（関節順・home）", "tools/make_spec.py"],
    ["モデル", "~/kxreus/kxrl2s-variants.l", "足平派生の EusLisp/URDF/native モデル", "(kxrl2s-variant-urdf-all)"],
  ], 0.55, 1.3, 12.2, [2.4, 3.6, 3.4, 2.8], { fs: 12, rowH: 0.56 });
}
{
  const s = content("通信の中身（kxr_espnow_proto.h）");
  table(s, [
    ["種類", "向き", "中身", "周期"],
    ["PROBE / HELLO / PAIR / PAIR_ACK", "ブリッジ ⇄ ロボット", "名前（kxrl2s*）・観測/行動の次元で相手を見つける", "起動時・再接続時"],
    ["CMD 0x22", "PC → ロボット", "9 バイトの指令 [A5][要求][vx][vy][wz][和]", "10 Hz"],
    ["TELEM 0x25 / STATUS 0x24", "ロボット → PC", "状態・指令値・ループ時間 ／ PC 制御の有無・成功/欠落数", "指令ごと ／ 1 Hz"],
    ["CLAIM 0x23", "PC → ロボット", "1 = PC が方策を担当、0 = 返す（300 ms で自動解除）", "10 Hz（構成 B）"],
    ["OBS 0x20", "ロボット → PC", "連番・観測 101 次元（int16 ×1000）", "50 Hz（構成 B）"],
    ["ACT 0x21", "PC → ロボット", "同じ連番・行動 30 次元（int16 ×1000）", "OBS ごと、12 ms 以内"],
  ], 0.55, 1.3, 12.2, [3.0, 2.0, 5.2, 2.0], { fs: 12.5, rowH: 0.55 });
  txt(s, "PC とブリッジの間は USB シリアル 500000 bps。EusLisp は起動時に C0 'KXPC1' C0 を送ってブリッジを SLIP 枠（FRAMED）に切り替え、" +
    "終わるときに RAW へ戻す。観測の並び: 角速度 3・重力方向 3・指令 3・位相 2・関節角 30・関節速度 30・前回の行動 30。",
    0.55, 5.45, 12.2, 1.2, { fontSize: 13, color: HEX.dk2 });
}

// ======================================================================
// 2. EusLisp
// ======================================================================
sectionSlide("EusLisp プログラム", "euslisp/kxrl2s-espnow.l — 構成 A・B を同じ関数で", "02");
{
  const s = content("kxrl2s-espnow.l の作り");
  const cls = [
    ["kx-port", "シリアルポート\nstty で raw にして fd を直接読む\n（select で待つ・来た分だけ読む）", HEX.accent6],
    ["kx-slip-reader", "SLIP の枠をほどく\nC0 区切り、DB DC / DB DD", HEX.accent6],
    ["kxrl2s-policy", "M5 形式の .bin を読み込み\nint16 重み × スケール → 行列\nELU の MLP を transform で計算", HEX.accent1],
    ["kxrl2s-espnow", "ブリッジ / USB 直結と話す本体\n:poll :run :walk :status\nOBS が来たら即 ACT（構成 B）", HEX.accent4],
  ];
  cls.forEach((c, i) => box(s, 0.55 + i * 3.1, 1.35, 2.9, 1.9, c[0], c[1], c[2], { sfs: 11.5 }));
  table(s, [
    ["関数", "すること"],
    ["(kxrl2s-init :robot :port :via :policy)", "ポートを開く。方策は downloadable_policies/<名前>/ の最新 .bin、モデルは models/<名前>.l"],
    ["(kxrl2s-status)", "ブリッジ（接続先・チャネル）とロボット（状態・PC 制御・欠落数）を表示"],
    ["(kxrl2s-walk vx vy wz :sec :mode)", "立ち上がって sec 秒歩き、止まる。:mode :onboard（A）／ :pc（B）"],
    ["(kxrl2s-demo :mode)", "前進・後退・左・右・左旋回・右旋回を 4 秒ずつ"],
    ["(kxrl2s-teleop :mode)", "端末からキー + Enter で操縦（w s a d q e、空行で止まる、x で終わる）"],
    ["(kxrl2s-stop) (kxrl2s-sit) (kxrl2s-free)", "その場で止まる・座る・脱力"],
    ["(kxrl2s-policy-selftest robot)", "実機なしで方策を読み込み、計算時間と行動を表示"],
  ], 0.55, 3.5, 12.2, [4.4, 7.8], { fs: 12, rowH: 0.4 });
}
{
  const s = content("使い方");
  code(s, [
    "$ cd ~/kxreus",
    "$ irteusgl m5stack/atoms3_m5stickv_kxrl2s/euslisp/kxrl2s-espnow.l",
    ";; PC に挿したブリッジ: AtomS3 なら /dev/ttyACM0、ATOM Echo なら /dev/ttyUSB0",
    "(kxrl2s-init :robot \"kxrl2s-60x80\" :port \"/dev/ttyACM0\")",
    "(kxrl2s-status)",
    "",
    ";; 構成 A: ロボットの AtomS3 の方策で前進 5 秒",
    "(kxrl2s-walk 0.15 0 0 :sec 5)",
    ";; 構成 B: この EusLisp の方策で同じことを",
    "(kxrl2s-walk 0.15 0 0 :sec 5 :mode :pc)",
    "(kxrl2s-demo :mode :pc)            ; 前後・左右・旋回",
    "(kxrl2s-teleop :mode :onboard)     ; キーで操縦",
    "(kxrl2s-close)",
    "",
    ";; ブリッジなしでロボットの AtomS3 に USB 直結（構成 A のみ）",
    "(kxrl2s-init :robot \"kxrl2s\" :port \"/dev/ttyACM0\" :via :usb)",
  ].join("\n"), 0.55, 1.3, 7.3, 5.55, 12);
  bullets(s, [
    { t: "事前に", b: true },
    "ロボット: atoms3/ のファーム、長押しで POLICY モード",
    "派生は機種名を切り替える（シリアルで robot kxrl2s-60x80、またはスマホの「機種を確認・変更する」）",
    "構成 A で派生を歩かせるには、その派生の .bin をスマホのページからロボットに入れておく",
    "PC: pc_bridge/ を書いた AtomS3 か ATOM Echo を USB に挿す。名前が kxrl2s で始まるロボットを自動で見つける",
    { t: "速度の範囲", b: true },
    "学習した範囲 |vx|, |vy| ≤ 0.3 m/s、|wz| ≤ 0.3 rad/s（実用は 0.1〜0.2）",
  ], 8.1, 1.3, 4.7, 5.5, 13);
}
{
  const s = content("実機なしでの確認");
  const st = [
    ["0.5 ms", "EusLisp での方策 1 回の計算\n（101→256→128→64→30, Core i7）"],
    ["6 桁一致", "EusLisp と Python（pc_policy.py）の\n行動が小数第 6 位まで同じ"],
    ["237 / 237", "偽ブリッジが送った観測すべてに\n行動を返した（構成 B, 4.7 秒）"],
    ["0.0005", "返った行動と正解の最大差\n（int16 ×1000 の量子化分）"],
  ];
  st.forEach((c, i) => {
    const x = 0.55 + i * 3.1;
    card(s, x, 1.35, 2.9, 2.2, "F4F6F9");
    txt(s, c[0], x + 0.1, 1.5, 2.7, 0.85, { fontSize: 34, bold: true, color: HEX.accent1, align: "center" });
    txt(s, c[1], x + 0.1, 2.45, 2.7, 1.0, { fontSize: 12.5, color: HEX.dk2, align: "center" });
  });
  bullets(s, [
    "偽ブリッジ（Python）が仮想シリアルポートを作り、ブリッジ＋ロボットのふりをする。EusLisp はそのポートを実機と同じように開く",
    "構成 B: 50 Hz で乱数の観測を送り、返ってきた行動を Python の BinPolicy と比べる",
    "構成 A: 指令フレーム（RISE・RUN 0.15 0 0・RUN 0 0.1 0.2・HOLD）が正しいチェックサムで届き、テレメトリが EusLisp に表示されることを確認",
    { t: "実機ではまだ動かしていない（50 Hz の往復の遅れ・無線の欠落は実機で要確認）", c: HEX.accent5 },
  ], 0.55, 3.85, 12.2, 2.9, 14);
}

// ======================================================================
// 3. 足平の派生
// ======================================================================
sectionSlide("足平を替えたモデル", "kxrsoles.l の 60x80・70x100 の足平に交換した kxrl2s-60x80 / kxrl2s-70x100", "03");
{
  const s = content("kxrsoles.l の足平 2 種と純正足平");
  fit(s, "soles3.png", 0.55, 1.3, 7.2, 2.4);
  table(s, [
    ["", "kxrl2s（純正）", "kxrl2s-60x80", "kxrl2s-70x100"],
    ["足平", "kxr-sole（KXR 純正）", "kxr-small-sole 80 60 8.0 3.0 3.0 2.5 18", "kxr-small-sole 100 70 8.0 3.0 3.0 3.0 18"],
    ["幅 × 長さ × 厚さ", "約 67 × 107 × 10 mm", "60 × 80 × 8 mm", "70 × 100 × 8 mm"],
    ["足首から外側 / 内側", "46 / 21 mm", "40 / 20 mm", "50 / 20 mm"],
    ["ankle-r リンクの質量", "38.4 g", "29.7 g", "40.8 g"],
  ], 0.55, 3.95, 7.3, [1.7, 1.8, 1.9, 1.9], { fs: 11, rowH: 0.48 });
  ["kxrl2s", "kxrl2s-60x80", "kxrl2s-70x100"].forEach((r, i) => {
    fit(s, `model_${r}.png`, 8.1 + i * 1.6, 1.4, 1.5, 3.2);
    txt(s, r, 8.1 + i * 1.6, 4.65, 1.5, 0.3, { fontSize: 10.5, bold: true, align: "center", color: HEX.accent3 });
  });
  bullets(s, [
    "幅のずれ（yw > 40 のとき (yw−40)/2）は純正と同じく外側へ",
    "足平の中心は足首の真下から前へ 4 mm",
    "質量・重心・慣性は足平込みで作り直し",
  ], 8.1, 5.15, 4.7, 1.7, 12.5);
}
{
  const s = content("モデルを作ってから学習するまで");
  const st = [
    ["kxrl2s-variants.l", "生成中だけ kxr-sole を\n差し替えて kxrl2s を作る", HEX.accent3],
    ["URDF・native", "urdfs/<名前>/\nmodels/<名前>.l", HEX.accent3],
    ["MJCF・home", "build_mjcf.py\n立ち姿勢・足裏の基準点は\nkxrl2s と共通、高さだけ合わせる", HEX.accent2],
    ["学習", "標準 kxrl2s の方策から\n追加学習 1500 回\n（ina-24 GPU1）", HEX.accent4],
    ["配布・実機", "make_spec.py\nexport_policy_upload.py\n→ .bin・ファームの機種名", HEX.accent1],
  ];
  st.forEach((c, i) => {
    box(s, 0.45 + i * 2.55, 1.45, 2.3, 2.0, c[0], c[1], c[2], { sfs: 11.5, tfs: 13.5 });
    if (i < st.length - 1) arrow(s, 0.45 + i * 2.55 + 2.3, 2.45, 0.45 + (i + 1) * 2.55, 2.45, "", HEX.accent6);
  });
  code(s, [
    "$ cd ~/kxreus",
    "$ xvfb-run -a irteusgl kxrl2s-variants.l \"(kxrl2s-variant-urdf-all)\" \"(kxrl2s-variant-model-all)\" \"(exit)\"",
    "$ cd walking-kxr-rl",
    "$ KXREUS_ROOT=~/kxreus .venv/bin/python robot/build_mjcf.py kxrl2s-60x80",
    "$ KXREUS_ROOT=~/kxreus .venv/bin/python robot/measure_home.py kxrl2s-60x80",
    "  （home.json: joint_pos・foot_offsets の x,y は kxrl2s と同じ。base_height と足裏の高さだけ合わせ直す）",
    "  kxr_rl/robots.py の DEFAULT_ROBOTS に \"kxrl2s-60x80\" \"kxrl2s-70x100\" を追加",
    "$ ssh ina-24 ... ~/bin/gpu-ledger run ... -- ./run_soles.sh 1500      # docs/kxrl2s_series/tools/",
  ].join("\n"), 0.55, 3.75, 12.2, 2.4, 11.5);
  txt(s, "新しい足平を足すとき: kxrl2s-variants.l の *kxrl2s-variants* に 1 行（名前と kxr-small-sole の引数）、" +
    "ファームの policy.h / policy.cpp / policy_mode.cpp に 1 行ずつ、downloadable_policies/<名前>/ を作る。", 0.55, 6.3, 12.2, 0.6, { fontSize: 12.5, color: HEX.dk2 });
}

// ======================================================================
// 4. 学習
// ======================================================================
sectionSlide("全方向歩行の学習", "標準 kxrl2s の方策を出発点に、足平ごとに追加学習（MuJoCo, walking-kxr-rl）", "04");
{
  const s = content("学習のやり方");
  bullets(s, [
    { t: "出発点: 標準 kxrl2s の全方向歩行の方策（ft7 model_19994）", b: true },
    "観測 101・行動 30・関節の並びは派生でも同じなので、そのまま読み込める",
    { t: "まず「そのまま流用」（ゼロショット）を評価", b: true },
    "学習し直さずに、新しい足平のモデルで標準 kxrl2s の方策を歩かせる（右の表）",
    "立ち姿勢を派生ごとに自動計測すると（腕・足首が最大 0.8 rad 違う）、方策の基準がずれて転倒が出た。立ち姿勢を kxrl2s と同じにすると転ばずに歩ける",
    { t: "追加学習（各 1500 回, 4096 環境, 2 体並列で約 50 分）", b: true },
    "全方向の指令 |v| ≤ 0.3 m/s・|wz| ≤ 0.3 rad/s、追従の幅 KXR_OMNI_STD 0.1、エントロピー係数 0.003、自己衝突 ON（標準 kxrl2s の最後の段と同じ）",
    "足裏の基準点（足の高さ・滑り・左右間隔を測る点）も kxrl2s と同じ位置にする。足裏の中心にした回は、受け継いだ歩き方が左右間隔の罰（−5〜−11、標準では −0.02）を受け、前後・横に進まなくなった（前進 0.02 m/s）",
  ], 0.55, 1.3, 7.0, 5.5, 13.5);
  const rows = [["", "転倒", "前進", "横", "接触"]];
  [["kxrl2s（自分用）", RES.base], ["60x80 流用", RES.z60], ["70x100 流用", RES.z70],
   ["60x80 流用（自動計測の姿勢）", RES.o60], ["70x100 流用（自動計測の姿勢）", RES.o70]].forEach(([n, r]) => {
    rows.push([n, pc(r && r.fall), r ? f2(r.F) : "—", r ? f2(r.L) : "—", pc(r && r.contact)]);
  });
  rows.push(["60x80 追加学習（足裏中心基準）", pc(RES.c60 && RES.c60.fall), RES.c60 ? f2(RES.c60.F) : "—", RES.c60 ? f2(RES.c60.L) : "—", pc(RES.c60 && RES.c60.contact)]);
  rows.push(["70x100 追加学習（足裏中心基準）", pc(RES.c70 && RES.c70.fall), RES.c70 ? f2(RES.c70.F) : "—", RES.c70 ? f2(RES.c70.L) : "—", pc(RES.c70 && RES.c70.contact)]);
  table(s, rows, 7.8, 1.4, 5.0, [1.9, 0.7, 0.8, 0.8, 0.8], { fs: 11, rowH: 0.42 });
  txt(s, "MuJoCo で 16 体 × 8 区間（前・後・左・右・斜め・左旋回・右旋回・停止）を評価。前進・横は m/s、接触は自己衝突した時間の割合", 7.8, 5.6, 5.0, 1.0, { fontSize: 11.5, color: HEX.accent6 });
}
{
  const s = content("学習曲線");
  const cv = J("curves.json");
  if (cv) {
    const names = Object.keys(cv);
    const step = 25, n0 = Math.min(...names.map((n) => cv[n].length));
    const data = names.map((n) => {
      const pts = cv[n].slice(0, n0).filter((p, i) => i % step === 0);
      return { name: n, labels: pts.map((p) => String(p[0] - cv[n][0][0])), values: pts.map((p) => p[2]) };
    });
    s.addChart(pres.charts.LINE, data, {
      x: 0.55, y: 1.3, w: 7.6, h: 5.5, showTitle: true, title: "速度追従の報酬（大きいほど指令どおり）", titleFontSize: 14, titleFontFace: "+mn-lt",
      chartColors: [HEX.accent3, HEX.accent1, HEX.accent5, HEX.accent2].slice(0, names.length), lineSize: 2, lineDataSymbol: "none",
      catAxisLabelColor: HEX.accent6, valAxisLabelColor: HEX.accent6, catAxisLabelFontSize: 10, valAxisLabelFontSize: 10,
      catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt", catAxisTitle: "追加学習の反復回数", showCatAxisTitle: true, catAxisTitleFontSize: 11,
      valGridLine: { color: "D5DCE5", size: 0.5 }, catGridLine: { style: "none" }, showLegend: true, legendPos: "b", legendFontSize: 11, legendFontFace: "+mn-lt",
      catAxisLabelFrequency: 20, objectName: nm("chart-curves"),
    });
  } else txt(s, "(data/curves.json なし)", 0.55, 1.3, 6, 0.4, { color: HEX.accent5 });
  bullets(s, [
    "立ち姿勢と足裏の基準点を kxrl2s とそろえると、追加学習は最初から崩れずに伸びる",
    "足裏の中心を基準にした回（赤の線）は、始めの 200 回で追従がほぼ 0 まで落ち、3000 回続けても前後・横の速さは戻らなかった（前進 0.02 m/s）",
    "教訓: 方策を引き継ぐときは、観測・行動の基準（立ち姿勢）だけでなく報酬の基準点もそろえる",
  ], 8.4, 1.5, 4.4, 4.0, 13.5);
}
{
  const s = content("結果：方向ごとの速さ（MuJoCo）");
  const dirs = ["前", "後", "左", "右", "左旋回", "右旋回"];
  const key = ["F", "B", "L", "R", "TL", "TR"];
  const ser = [["kxrl2s", RES.base], ["kxrl2s-60x80", RES.f60], ["kxrl2s-70x100", RES.f70]].filter(([, r]) => r);
  if (ser.length) {
    s.addChart(pres.charts.BAR, ser.map(([n, r]) => ({ name: n, labels: dirs, values: key.map((k) => Math.abs(r[k])) })), {
      x: 0.55, y: 1.3, w: 7.4, h: 5.4, barDir: "col", barGrouping: "clustered", showTitle: true,
      title: "達成した速さ（指令 0.24 m/s・0.24 rad/s, 絶対値）", titleFontSize: 14, titleFontFace: "+mn-lt",
      chartColors: [HEX.accent6, HEX.accent3, HEX.accent1], showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "0.00",
      dataLabelFontSize: 9, dataLabelFontFace: "+mn-lt", catAxisLabelColor: HEX.dk2, valAxisLabelColor: HEX.accent6,
      catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt", valAxisMinVal: 0, valAxisMaxVal: 0.3,
      valGridLine: { color: "D5DCE5", size: 0.5 }, catGridLine: { style: "none" }, showLegend: true, legendPos: "b", legendFontFace: "+mn-lt",
      objectName: nm("chart-speeds"),
    });
  }
  const rows = [["", "転倒", "接触", "前進"]];
  [["kxrl2s", RES.base], ["60x80 流用", RES.z60], ["60x80 追加学習", RES.f60], ["70x100 流用", RES.z70], ["70x100 追加学習", RES.f70]].forEach(([n, r]) => {
    rows.push([n, pc(r && r.fall), pc(r && r.contact), r ? f2(r.F) : "—"]);
  });
  table(s, rows, 8.2, 1.4, 4.6, [1.9, 0.9, 0.9, 0.9], { fs: 12, rowH: 0.48 });
  txt(s, VAR.result_note || "", 8.2, 4.5, 4.6, 2.3, { fontSize: 12.5, color: HEX.dk2 });
}
for (const [r, label] of [["kxrl2s-60x80", "60×80 mm"], ["kxrl2s-70x100", "70×100 mm"]]) {
  const s = content(`MuJoCo：${r}（足平 ${label}）`);
  vid(s, `mj_${r}_ft`, 0.45, 1.3, 6.3, 5.2, "追加学習後: 前・後・左・右・斜め・左旋回・右旋回・停止（斜め上から）");
  vid(s, `mj_${r}_side`, 6.85, 1.3, 6.0, 5.2, "同じ方策を真横から");
}
{
  const s = content("流用時と追加学習後（MuJoCo）");
  vid(s, "mj_kxrl2s-60x80_zeroshot", 0.45, 1.3, 3.05, 2.65, "60x80 流用");
  vid(s, "mj_kxrl2s-60x80_ft", 3.6, 1.3, 3.05, 2.65, "60x80 追加学習後");
  vid(s, "mj_kxrl2s-70x100_zeroshot", 0.45, 4.15, 3.05, 2.65, "70x100 流用");
  vid(s, "mj_kxrl2s-70x100_ft", 3.6, 4.15, 3.05, 2.65, "70x100 追加学習後");
  bullets(s, [
    { t: "流用（標準 kxrl2s の方策そのまま）", b: true },
    `60x80: 転倒 ${pc(RES.z60 && RES.z60.fall)}、接触 ${pc(RES.z60 && RES.z60.contact)}`,
    `70x100: 転倒 ${pc(RES.z70 && RES.z70.fall)}、接触 ${pc(RES.z70 && RES.z70.contact)}`,
    { t: "追加学習後", b: true },
    `60x80: 転倒 ${pc(RES.f60 && RES.f60.fall)}、接触 ${pc(RES.f60 && RES.f60.contact)}`,
    `70x100: 転倒 ${pc(RES.f70 && RES.f70.fall)}、接触 ${pc(RES.f70 && RES.f70.contact)}`,
    "立ち姿勢をそろえれば流用でも十分に歩ける。追加学習（1500 回）で 70x100 の足どうしの接触がなくなった",
  ], 6.95, 1.4, 5.85, 5.4, 14);
}
{
  const s = content("irtviewer：EusLisp のモデルで同じ歩行を再生");
  vid(s, "irt_kxrl2s-60x80", 0.45, 1.3, 6.15, 4.9, "kxrl2s-60x80（models/kxrl2s-60x80.l）");
  vid(s, "irt_kxrl2s-70x100", 6.75, 1.3, 6.15, 4.9, "kxrl2s-70x100（models/kxrl2s-70x100.l）");
  txt(s, "MuJoCo で歩かせたときの胴体の位置・姿勢と 30 関節の角度を記録（omni_eval.py --qpos-out）し、EusLisp のモデルに 25 fps で当てはめて描画" +
    "（docs/kxrl2s_series/tools/run_walk_irt.sh → qpos2l.py → rec_walk_irt.l）。物理計算はしていない（運動学の再生）。",
    0.55, 6.25, 12.2, 0.7, { fontSize: 12, color: HEX.accent6 });
}

// ======================================================================
// 5. 実機
// ======================================================================
sectionSlide("実機で試す", "ファームを書き、機種名を合わせ、EusLisp から A・B を切り替える", "05");
{
  const s = content("実機で試す手順");
  const st = [
    ["1", "ファームを書く", "cd m5stack/atoms3_m5stickv_kxrl2s\n./flash.sh /dev/ttyACM0（ロボットの AtomS3）\n./flash.sh bridge /dev/ttyACM0（PC 側 AtomS3）\nまたは ./flash.sh echo /dev/ttyUSB0"],
    ["2", "機種名を合わせる", "シリアルで robot kxrl2s-60x80\n（またはスマホの「機種を確認・変更する」）\n再起動後に有効"],
    ["3", "方策を入れる（構成 A）", "スマホのページの方策ダウンロードで\ndownloadable_policies/kxrl2s-60x80/ の .bin\n（構成 B だけなら不要）"],
    ["4", "EusLisp から動かす", "(kxrl2s-init :robot \"kxrl2s-60x80\")\n(kxrl2s-walk 0.1 0 0 :sec 3)\n(kxrl2s-walk 0.1 0 0 :sec 3 :mode :pc)"],
  ];
  st.forEach((c, i) => {
    const x = 0.55 + i * 3.1;
    card(s, x, 1.35, 2.9, 3.6, "F4F6F9");
    s.addShape(pres.shapes.OVAL, { x: x + 0.2, y: 1.5, w: 0.6, h: 0.6, fill: { color: HEX.accent1 }, line: { color: HEX.accent1 }, objectName: nm("step") });
    txt(s, c[0], x + 0.2, 1.5, 0.6, 0.6, { fontSize: 20, bold: true, color: "FFFFFF", align: "center", valign: "middle" });
    txt(s, c[1], x + 0.9, 1.55, 1.95, 0.5, { fontSize: 15, bold: true, valign: "middle" });
    txt(s, c[2], x + 0.2, 2.3, 2.6, 2.5, { fontSize: 11.5, color: HEX.dk2, fontFace: MONO });
  });
  bullets(s, [
    { t: "最初は低い速度（0.1 m/s）・吊った状態から。転びそうなら (kxrl2s-stop)、Ctrl-C でもロボットは 100〜300 ms で自分の制御に戻る", b: true },
    "構成 B でロボットの STATUS の miss（PC の行動が間に合わなかった回数）が増えるときは、irtviewer の表示を止める（:viewer nil）",
    "足平を付け替えたら、機種名と方策を必ずそろえる（60x80 の機体に 70x100 の方策を入れない）",
  ], 0.55, 5.2, 12.2, 1.7, 13.5);
}
{
  const s = content("まとめと残っていること");
  card(s, 0.55, 1.3, 6.0, 5.5, "F4F6F9");
  pill(s, "できたこと", 0.8, 1.5, 2.4, HEX.accent3, { h: 0.42, fs: 14 });
  bullets(s, [
    "EusLisp 1 本（kxrl2s-espnow.l）で構成 A（ロボット上）と構成 B（PC 上）を切り替えて歩かせられる",
    "足平派生 kxrl2s-60x80・kxrl2s-70x100 のモデル（EusLisp・URDF・MJCF）",
    "標準 kxrl2s の方策から追加学習した全方向歩行（MuJoCo）、M5 用 .bin の配布",
    "ファームに 2 つの機種名を追加（同じファームで切り替え）",
    "MuJoCo と irtviewer の動画",
  ], 0.8, 2.1, 5.6, 4.6, 13.5);
  card(s, 6.8, 1.3, 6.0, 5.5, "FBF3EE");
  pill(s, "残っていること", 7.05, 1.5, 2.6, HEX.accent5, { h: 0.42, fs: 14 });
  bullets(s, [
    "実機での確認（構成 B の 50 Hz 往復の遅れと欠落、足平を替えた機体の歩行）",
    "足平が広い 70x100 は内側の縁どうしが近い。実機で足どうしが当たらないか確認する",
    "足平の摩擦・柔らかさは標準と同じ値でシミュレーションしている（実物の材質に合わせていない）",
    "斜め方向の歩行は標準 kxrl2s と同じく弱い",
  ], 7.05, 2.1, 5.6, 4.6, 13.5);
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  const sync = [process.env.HOME + "/.local/bin/pptx-video-sync", process.env.HOME + "/.claude/skills/pptx-video-sync/pptx-video-sync"].find((f) => fs.existsSync(f));
  if (sync) require("child_process").execFileSync(sync, [OUT], { stdio: "inherit" });
  console.log("wrote", OUT);
})();
