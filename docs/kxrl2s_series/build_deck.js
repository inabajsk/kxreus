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
    DX: S.DIAGONAL ? S.DIAGONAL[0] : null, DY: S.DIAGONAL ? S.DIAGONAL[1] : null, SX: S.STOP ? Math.hypot(S.STOP[0], S.STOP[1]) : null,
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

// ---------- モジュールつき 7 機種（ゼロから, data/m2） ----------
const ROB7 = [["kxrl2s", "KXR 純正", HEX.accent6], ["kxrl2s-70x100", "70×100", HEX.accent1], ["kxrl2s-60x80", "60×80", HEX.accent3],
  ["kxrl2s-50x80", "50×80", HEX.accent2], ["kxrl2s-40x80", "40×80", HEX.accent4], ["kxrl2s-50x60", "50×60", HEX.accent5], ["kxrl2s-40x50", "40×50", HEX.dk2]];
const readT = (f) => (fs.existsSync(D(f)) ? fs.readFileSync(D(f), "utf8") : null);
function leadOf(R, st) {
  const t = readT(`m2/logs/${R}_${st}.lead`); if (!t) return null;
  const l = t.split("\n").find((x) => x.startsWith("FORWARD ")); if (!l) return null;
  const m = l.match(/min\s+([-+\d.]+)\s+max\s+([-+\d.]+)\s+sc\s+(\d+)/);
  return m ? { min: +m[1], max: +m[2], sc: +m[3] } : null;
}
const alt = (l) => l && l.min < -30 && l.max > 30 && l.sc >= 6;
const M2 = {};
ROB7.forEach(([R]) => {
  const fsg = ["m2altbp", "m2alt2", "m2alt"].find((st) => fs.existsSync(D(`m2/sc_${R}_${st}.json`))) || "m2alt";
  const ter = {}, ter1 = {};
  const ts = ["m2r2bp", "m2rough2", "m2rough"].find((st) => fs.existsSync(D(`m2/sc_${R}_${st}.json`))) || "m2rough";
  ["rough", "slope_up", "stairs_up", "stairs_down"].forEach((t) => {
    const d1 = J(`m2/tr_${R}_m2rough_${t}.json`);
    if (d1) { const g = d1.segments.find((x) => x.segment === "FORWARD"); ter1[t] = { F: g ? g.achieved_mean[0] : null, fall: d1.fall_rate_any }; }
    const d = J(`m2/tr_${R}_${ts}_${t}.json`);
    if (d) { const g = d.segments.find((x) => x.segment === "FORWARD"); ter[t] = { F: g ? g.achieved_mean[0] : null, fall: d.fall_rate_any }; }
  });
  M2[R] = { fs: fsg, flat: summ(J(`m2/sc_${R}_${fsg}.json`)), lead: leadOf(R, fsg), flatT: summ(J(`m2/sc_${R}_${ts}.json`)), leadT: leadOf(R, ts), ter, ter1, ts };
});
const M2NOTE = J("m2/notes.json") || {};
// 7 本の動画を 4 + 3 で並べる
function vidGrid(title, robots, baseOf, capOf, note) {
  const s = content(title);
  robots.forEach(([R, , col], i) => {
    const row = i < 4 ? 0 : 1, k = row ? i - 4 : i;
    const x = (row ? 0.45 + 3.13 / 2 : 0.45) + k * 3.13, y = 1.2 + row * 2.85;
    pill(s, R, x + 0.15, y, 2.75, col, { fs: 10 });
    vid(s, baseOf(R), x, y + 0.38, 3.05, 1.98, "");
    txt(s, capOf(R), x, y + 2.42, 3.05, 0.3, { fontSize: 10, color: HEX.dk2, align: "center" });
  });
  if (note) txt(s, note, 0.55, 6.85, 12.2, 0.35, { fontSize: 11, color: HEX.accent6 });
  return s;
}

// ======================================================================
// 表紙
// ======================================================================
section("はじめに");
{
  const s = pres.addSlide({ masterName: "TITLE_DARK", sectionTitle: curSection });
  s.addText("kxrl2s シリーズ\n足平を替えたロボットを EusLisp から動かす", { placeholder: "title" });
  s.addText("ねじ込み脱着モジュールつきの kxrl2s と、kxrsoles.l の足平に替えた 6 機種の計 7 機種で、両足が交互に前へ出る歩行と地形歩行をゼロから学習する ／ " +
    "方策をロボットの AtomS3 で動かす構成と、PC の EusLisp で動かす構成を同じプログラムで試す", { placeholder: "body" });
  ROB7.forEach(([r, sole], i) => {
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.6 + i * 1.75, y: 5.35, w: 1.6, h: 1.85, rectRadius: 0.1, fill: { color: "FFFFFF" }, line: { color: "FFFFFF" }, objectName: nm("cover-bg") });
    fit(s, `model_${r}.png`, 0.65 + i * 1.75, 5.4, 1.5, 1.45);
    txt(s, sole, 0.6 + i * 1.75, 6.85, 1.6, 0.3, { fontSize: 10.5, bold: true, color: HEX.accent3, align: "center" });
  });
}
{
  const s = content("このスライドの内容");
  const S = [
    ["1. 2 通りのシステム構成", HEX.accent4, ["A: 方策はロボットの AtomS3（50 Hz）。PC は歩行指令だけ", "B: 方策は PC の EusLisp。ロボットは観測を送り、行動を受け取る", "どちらも PC の USB に AtomS3 / ATOM Echo（pc_bridge）を挿して ESP-NOW"]],
    ["2. EusLisp プログラム", HEX.accent1, ["euslisp/kxrl2s-espnow.l 1 本で A・B とも", "(kxrl2s-walk 0.15 0 0 :mode :pc) のように切り替え", "B では観測の関節角で irtviewer のモデルも動く"]],
    ["3. 7 機種と学習", HEX.accent3, ["肩・脚の付け根・手首・足首にねじ込み脱着モジュール", "kxrl2s と足平を替えた 6 機種をゼロから学習（交互歩行 → 地形）", "MuJoCo と irtviewer（EusLisp モデル）の動画"]],
  ];
  S.forEach((c, i) => {
    const x = 0.55 + i * 4.12;
    card(s, x, 1.3, 3.95, 3.0, "F4F6F9");
    pill(s, c[0], x + 0.25, 1.5, 3.45, c[1], { h: 0.45, fs: 15 });
    bullets(s, c[2], x + 0.25, 2.15, 3.5, 2.1, 13.5);
  });
  ROB7.forEach(([r, sole], i) => {
    fit(s, `model_${r}.png`, 0.55 + i * 1.2, 4.5, 1.1, 1.9);
    txt(s, sole, 0.55 + i * 1.2, 6.4, 1.1, 0.3, { fontSize: 10, color: HEX.dk2, align: "center" });
  });
  txt(s, "左から KXR 純正足平（約 67×107 mm）と kxrsoles.l の kxr-small-sole 6 種。どれも肩・脚の付け根・手首・足首にねじ込み脱着モジュール（濃い灰色）が入る", 9.1, 4.5, 3.7, 1.45, { fontSize: 12, color: HEX.dk2 });
  txt(s, "置き場所: m5stack/atoms3_m5stickv_kxrl2s/（ファーム・EusLisp・方策）、kxrl2s-variants.l（モデル）、" +
    "docs/kxrl2s_series/（このスライドと素材の作り方）", 9.1, 6.0, 3.7, 0.9, { fontSize: 10.5, color: HEX.accent6 });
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
sectionSlide("足平とねじ込み脱着モジュール", "kxrsoles.l の足平 6 種と KXR 純正足平の 7 機種。肩・脚の付け根・手首・足首にねじ込み脱着モジュールが入る", "03");
{
  const s = content("ねじ込み脱着モジュール（kxrl2s* の全機種）");
  fit(s, "module_part.png", 0.45, 1.3, 2.6, 2.15);
  txt(s, "12 角柱（半径 22・厚さ 10 mm）の中央に円柱（半径 17・厚さ 13 mm）＋ joint-base 1 つ", 0.45, 3.55, 2.6, 0.9, { fontSize: 11, color: HEX.dk2, align: "center" });
  [["module_shoulder.png", "肩ピッチ軸 → joint-base → モジュール → 腕"],
   ["module_hip.png", "脚の付け根のヨー軸 → joint-base → モジュール → 脚"],
   ["module_wrist.png", "手首のロール軸 → joint-base → モジュール → グリッパ"],
   ["module_foot.png", "足首 → モジュール → joint-base → 足平"]].forEach(([f, cap], i) => {
    const x = 3.25 + i * 2.45;
    fit(s, f, x, 1.3, 2.35, 2.15);
    txt(s, cap, x, 3.6, 2.35, 0.9, { fontSize: 11, color: HEX.dk2, align: "center" });
  });
  table(s, [
    ["", "モジュールなし", "モジュールあり（今のモデル）"],
    ["1 か所の長さ", "—", "19 mm（joint-base 6 ＋ 13 mm）"],
    ["脚（付け根のヨー〜足裏）", "", "+38 mm（ヨー 19 ＋ 足首 19）"],
    ["kxrl2s の全高 / 肩幅", "323 / 263 mm", "361 / 294 mm"],
    ["立ち姿勢の胴の高さ（MuJoCo）", "0.193 m", "0.231 m"],
  ], 0.55, 4.55, 7.6, [2.6, 2.0, 3.0], { fs: 11, rowH: 0.4 });
  bullets(s, [
    "rcb4robotconfig.l の \"kxrl2s\" に :joint-module t（肩・脚・手首）と :sole-module t（足首）。派生 6 機種も引き継ぐ",
    "kxrlinks.l: kxr-screw-module・kxr-insert-module-under。関節の数（30）は変わらない",
    "胴の高さ・足の長さが変わったので、7 機種とも URDF・MJCF を作り直し、歩行・地形の学習をゼロからやり直した",
  ], 8.35, 4.55, 4.5, 2.4, 11.5);
}
{
  const s = content("7 機種のモデル（モジュールつき）");
  const V = [
    ["kxrl2s", "KXR 純正 約 67×107×10"], ["kxrl2s-70x100", "70×100×8"], ["kxrl2s-60x80", "60×80×8"],
    ["kxrl2s-50x80", "50×80×8"], ["kxrl2s-40x80", "40×80×7"], ["kxrl2s-50x60", "50×60×6（足首より前へ 5 mm）"], ["kxrl2s-40x50", "40×50×6（足首より前へ 5 mm）"],
  ];
  V.forEach(([r, sole], i) => {
    const x = 0.4 + i * 1.79;
    fit(s, `model_${r}.png`, x, 1.35, 1.7, 3.3);
    txt(s, r, x, 4.7, 1.7, 0.3, { fontSize: 10.5, bold: true, align: "center", color: HEX.accent3 });
    txt(s, sole + " mm", x, 5.0, 1.7, 0.55, { fontSize: 9.5, align: "center", color: HEX.dk2 });
  });
  bullets(s, [
    "派生 6 機種は rcb4robotconfig.l の *kxrl2s-sole-variants* に 1 行ずつ（:sole (:small 長さ 幅 厚さ tx ty tz r [heel])）。(make-kxr-robot \"kxrl2s-50x60\") で作れる",
    "models/kxrl2s.l と models/kxrl2s-*.l（native モデル）、urdfs/<名前>/（学習用）を同じモデルから書き出す",
  ], 0.55, 5.7, 12.2, 1.3, 12);
}
{
  const s = content("モデルを作ってから学習するまで");
  const st = [
    ["rcb4robotconfig.l", "\"kxrl2s\" と派生 6 機種\n（:sole・:joint-module・\n:sole-module）", HEX.accent3],
    ["URDF・native", "urdfs/<名前>/\nmodels/<名前>.l", HEX.accent3],
    ["MJCF・home", "build_mjcf.py\n立ち姿勢は kxrl2s と共通、\n胴の高さと足裏だけ合わせる", HEX.accent2],
    ["学習（ゼロから）", "交互歩行 5000 回\n→ 交互か確かめる\n→ 地形 2000 回", HEX.accent4],
    ["配布・実機", "make_spec.py\nexport_policy_upload.py\n→ .bin・ファームの機種名", HEX.accent1],
  ];
  st.forEach((c, i) => {
    box(s, 0.45 + i * 2.55, 1.45, 2.3, 2.0, c[0], c[1], c[2], { sfs: 11.5, tfs: 13.5 });
    if (i < st.length - 1) arrow(s, 0.45 + i * 2.55 + 2.3, 2.45, 0.45 + (i + 1) * 2.55, 2.45, "", HEX.accent6);
  });
  code(s, [
    "$ cd ~/kxreus",
    "$ for r in kxrl2s kxrl2s-60x80 ...; do irteusgl kxrl2s-variants.l \"(kxrl2s-variant-urdf \\\"$r\\\")\" \"(exit)\"; done",
    "$ irteusgl kxrl2s-variants.l \"(kxrl2s-variant-model-all)\" \"(exit)\"        # models/kxrl2s-*.l",
    "$ cd walking-kxr-rl",
    "$ KXREUS_ROOT=~/kxreus .venv/bin/python robot/build_mjcf.py kxrl2s kxrl2s-60x80 ...",
    "  （home.json: 関節角は kxrl2s と同じ。胴の高さと足裏の位置だけ新しいモデルに合わせる）",
    "$ STAGE=./alt_stage2.sh ./pipe.sh kxrl2s-60x80    # 交互歩行 5000 回 → 交互か確認 → 地形 2000 回",
  ].join("\n"), 0.55, 3.75, 12.2, 2.4, 11.5);
  txt(s, "新しい足平を足すとき: *kxrl2s-sole-variants* に 1 行、kxr_rl/robots.py の DEFAULT_ROBOTS に 1 つ、" +
    "ファームの policy.h / policy.cpp / policy_mode.cpp に 1 行ずつ、downloadable_policies/<名前>/ を作る。", 0.55, 6.3, 12.2, 0.6, { fontSize: 12.5, color: HEX.dk2 });
}

// ======================================================================
// 4. 学習
// ======================================================================
sectionSlide("モジュールつき 7 機種の学習（ゼロから）", "交互歩行 5000 回 → 両足が交互に前へ出るか確認 → 地形 2000 回。7 機種とも新しい URDF・MJCF で最初から（MuJoCo, walking-kxr-rl）", "04");
{
  const s = content("学習のやり方（7 機種ともゼロから）");
  const st = [
    ["段 1：交互歩行", "平地・全方向 5000 回\n4096 環境", HEX.accent3],
    ["確認", "前進中に左右の足が\n交互に前へ出るか", HEX.accent2],
    ["（だめなら）", "歩幅報酬 ×3 で\n1500 回追加", HEX.accent6],
    ["段 2：地形", "地形の梯子で 2000 回\n上り坂・上り階段を多め", HEX.accent4],
    ["評価・動画", "平地・でこぼこ・上り坂・\n上り/下り階段（難しさ 0.8）", HEX.accent1],
  ];
  st.forEach((c, i) => {
    box(s, 0.45 + i * 2.55, 1.35, 2.3, 1.55, c[0], c[1], c[2], { sfs: 11.5, tfs: 13.5 });
    if (i < st.length - 1) arrow(s, 0.45 + i * 2.55 + 2.3, 2.1, 0.45 + (i + 1) * 2.55, 2.1, "", HEX.accent6);
  });
  bullets(s, [
    { t: "なぜゼロから：モジュールで脚が 38 mm 長くなり（胴の高さ 0.193 → 0.231 m）、腕・手首も 19 mm ずつ伸びた。前のモデルの方策は使わない", b: true },
    "段 1：全方向の指令 |v| ≤ 0.3 m/s・|wz| ≤ 0.3 rad/s。足の位置を測る点は足裏の中心。「左右の足の前後差 = 歩幅 × sin(歩行位相)」に近いほど得点が入る歩幅報酬 ×2（幅 0.03）、足の間隔の罰則なし、自己衝突の罰則あり、エントロピー係数 0.003",
    "確認：前進 3 秒の区間で左右の足の前後差を測り、最小 < −30 mm・最大 > +30 mm・入れ替わり 6 回以上なら交互歩行とみなす（lead_xml.py）",
    "段 2：KXR-L6 と同じ地形の梯子（平地・坂・でこぼこ・波・階段 2.8〜3.5 cm）。上り坂と上り階段をそれぞれ 30 % にふやし、進んだ距離に比例する報酬を加える",
    "計算機：ina-24 GPU0（kxrl2s・60x80・70x100 を同時に）、hatori（50x80 → 50x60）、spark1（40x80）、spark2（40x50）",
  ], 0.55, 3.15, 12.2, 3.8, 13);
}
{
  const s = content("学習曲線（段 1：交互歩行 5000 回）");
  const cv = J("m2/curves.json");
  if (cv) {
    const names = ROB7.map((r) => r[0]).filter((n) => cv[n] && cv[n].length);
    const step = 100;
    const data = names.map((n) => {
      const pts = cv[n].filter((p, i) => i % step === 0);
      return { name: n, labels: pts.map((p) => String(p[0])), values: pts.map((p) => p[2]) };
    });
    s.addChart(pres.charts.LINE, data, {
      x: 0.55, y: 1.3, w: 7.8, h: 5.5, showTitle: true, title: "速度追従の報酬（大きいほど指令どおり）", titleFontSize: 14, titleFontFace: "+mn-lt",
      chartColors: names.map((n) => ROB7.find((r) => r[0] === n)[2]), lineSize: 2, lineDataSymbol: "none",
      catAxisLabelColor: HEX.accent6, valAxisLabelColor: HEX.accent6, catAxisLabelFontSize: 10, valAxisLabelFontSize: 10,
      catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt", catAxisTitle: "学習の反復回数", showCatAxisTitle: true, catAxisTitleFontSize: 11,
      valGridLine: { color: "D5DCE5", size: 0.5 }, catGridLine: { style: "none" }, showLegend: true, legendPos: "b", legendFontSize: 10, legendFontFace: "+mn-lt",
      catAxisLabelFrequency: 10, objectName: nm("chart-curves-m2"),
    });
  } else txt(s, "(data/m2/curves.json なし)", 0.55, 1.3, 6, 0.4, { color: HEX.accent5 });
  bullets(s, M2NOTE.curves || ["7 機種とも同じ設定・同じ乱数の初期値から学習"], 8.6, 1.5, 4.3, 5.0, 13);
}
{
  const s = content("段 1 の結果：両足が交互に前へ出るか（平地・16 体）");
  const rows = [["機種", "前進 m/s", "横 m/s", "旋回 rad/s", "転倒", "自己接触", "足の前後差（前進 3 秒）", "入れ替わり", "交互"]];
  ROB7.forEach(([R]) => {
    const m = M2[R], r = m.flat, l = m.lead;
    rows.push([R + (m.fs === "m2alt2" ? "＊" : ""), r ? f2(r.F) : "—", r ? f2(r.L) : "—", r ? f2(r.TL) : "—", pc(r && r.fall), pc(r && r.contact),
      l ? `${l.min.toFixed(0)} 〜 +${l.max.toFixed(0)} mm` : "—", l ? `${l.sc} 回` : "—", l ? (alt(l) ? "○" : "×") : "—"]);
  });
  table(s, rows, 0.55, 1.35, 12.2, [1.75, 1.05, 1.0, 1.15, 0.9, 1.05, 2.6, 1.3, 0.9], { fs: 12, rowH: 0.47 });
  bullets(s, M2NOTE.flat || [
    "指令 0.24 m/s・0.24 rad/s。前進・後退・左・右・斜め・左旋回・右旋回・停止 各 3 秒を 16 体で同時に評価（omni_eval.py）",
    "足の前後差：右足に対する左足の前後の位置（mm）。正なら左足が前。交互歩行なら正と負を行き来する",
    "＊ 確認で交互にならず、歩幅報酬 ×3 で 1500 回追加学習したもの",
  ], 0.55, 5.35, 12.2, 1.6, 12.5);
}
vidGrid("7 機種の交互歩行（MuJoCo・同じ指令列）", ROB7, (R) => `mj_${R}_m2`, (R) => {
  const m = M2[R], r = m.flat, l = m.lead;
  return r ? `前進 ${f2(r.F)} m/s・前後差 ${l ? l.min.toFixed(0) + "〜+" + l.max.toFixed(0) + " mm" : "—"}` : "";
}, "どれも同じ指令列（前・後・左・右・斜め・左旋回・右旋回・停止 各 3 秒, 0.24 m/s・0.24 rad/s）で、斜め上の同じカメラから撮影");
{
  const s = content("全方向の歩行：8 つの指令での速度（平地・16 体）");
  const rows = [["機種", "前進", "後退", "左", "右", "斜め（前, 左）", "左旋回", "右旋回", "停止", "転倒"]];
  ROB7.forEach(([R]) => {
    const r = M2[R].flat;
    rows.push(r ? [R, f2(r.F), f2(r.B), f2(r.L), f2(r.R), `${f2(r.DX)}, ${f2(r.DY)}`, f2(r.TL), f2(r.TR), f2(r.SX), pc(r.fall)] : [R, "—", "—", "—", "—", "—", "—", "—", "—", "—"]);
  });
  rows.push(["指令", "0.24", "−0.24", "0.24", "−0.24", "0.17, 0.17", "0.24", "−0.24", "0", ""]);
  table(s, rows, 0.55, 1.35, 12.2, [1.75, 1.05, 1.05, 1.05, 1.05, 1.75, 1.15, 1.15, 1.0, 1.2], { fs: 12, rowH: 0.42 });
  bullets(s, [
    "速度は m/s、旋回は rad/s。各指令 3 秒の平均（omni_eval.py・腕や脚どうしの衝突あり）。背中に AtomS3＋ベースを載せたモデル、段 1 の方策",
    "前後は指令の 8 割強（0.19〜0.21 m/s）、旋回はほぼ指令どおり（0.16〜0.24 rad/s）。7 機種とも全区間で転倒 0",
    "横は指令の半分ほど（0.09〜0.16 m/s）で、足の小さい 50x60・40x50 が遅め。斜めは横の成分が 0.06〜0.09 m/s と弱く、ほぼ前に進む",
  ], 0.55, 5.4, 12.2, 1.6, 12.5);
}
{
  const s = content("段 2 の結果：地形での前進（難しさ 0.8・16 体）");
  const T = [["rough", "でこぼこ"], ["slope_up", "上り坂"], ["stairs_up", "上り階段"], ["stairs_down", "下り階段"]];
  const rows = [["機種", ...T.map((t) => t[1]), "平地 前進", "地形学習後も交互"]];
  ROB7.forEach(([R]) => {
    const m = M2[R];
    const mixed = ROB7.some(([q]) => M2[q].ts !== "m2r2bp");
    rows.push([R + (mixed && m.ts === "m2r2bp" ? "†" : ""), ...T.map(([t]) => { const e = m.ter[t]; return e ? `${e.F === null ? "—" : e.F.toFixed(2)} m/s・${pc(e.fall)}` : "—"; }),
      m.flatT ? f2(m.flatT.F) + " m/s" : "—", m.leadT ? `${alt(m.leadT) ? "○" : "×"}（${m.leadT.min.toFixed(0)}〜+${m.leadT.max.toFixed(0)} mm）` : "—"]);
  });
  table(s, rows, 0.55, 1.35, 12.2, [1.75, 1.75, 1.75, 1.75, 1.75, 1.2, 2.25], { fs: 11.5, rowH: 0.47 });
  const nbp = ROB7.filter(([R]) => M2[R].ts === "m2r2bp").length;
  if (nbp && nbp < ROB7.length) txt(s, `† 背中の AtomS3＋ベースつきモデルで評価し直した ${nbp} 機種（地形学習を 3000 回延ばした後の方策）。ほかは前のモデル・段 2 の 2000 回後`,
    0.55, 5.18, 12.2, 0.3, { fontSize: 11, color: HEX.dk2 });
  bullets(s, M2NOTE.terrain || [
    "各マスは前進指令 0.24 m/s のときの前進速度・その地形で 1 回でも転んだ体の割合（16 体, 前・後・左・右・旋回など全区間を通して）",
    "地形の難しさ 0.8：坂 約 15°、階段の段差 2.8 cm・踏面 12 cm、でこぼこ 3.2 cm",
  ], 0.55, 5.55, 12.2, 1.45, 12);
}
{
  const s = content("kxrl2s の地形歩行（段 2 の 5000 回後）");
  [["flat", "平地"], ["rough", "でこぼこ"], ["slope_up", "上り坂"], ["stairs_up", "上り階段"], ["stairs_down", "下り階段"]].forEach(([t, n], i) => {
    const x = 0.45 + i * 2.5;
    pill(s, n, x + 0.1, 1.3, 2.25, HEX.accent6);
    const e = M2.kxrl2s.ter[t];
    vid(s, `mj_kxrl2s_m2t_${t}`, x, 1.75, 2.45, 1.95, t === "flat" ? (M2.kxrl2s.flatT ? `前進 ${f2(M2.kxrl2s.flatT.F)} m/s` : "") : (e ? `前進 ${e.F.toFixed(2)} m/s・転倒 ${pc(e.fall)}` : ""));
  });
  bullets(s, M2NOTE.kxrl2s_terrain || ["指令列は平地と同じ（前・後・左・右・斜め・旋回・停止、各 3 秒）"], 0.55, 4.3, 12.2, 2.6, 13);
}
for (const [t, n] of [["slope_up", "上り坂（約 15°）"], ["stairs_up", "上り階段（2.8 cm）"]]) {
  vidGrid(`7 機種の地形歩行：${n}`, ROB7, (R) => `mj_${R}_m2t_${t}`, (R) => {
    const e = M2[R].ter[t]; return e ? `前進 ${e.F.toFixed(2)} m/s・転倒 ${pc(e.fall)}` : "";
  }, "段 2（地形 2000＋3000 回）後の方策を、背中に AtomS3＋ベースを載せたモデルで評価。難しさ 0.8、指令列は平地と同じ");
}
// ---------- 段 3：地形に気づく方策（A+B）。データは ../kxr_terrain_aware/data/raw（tools/collect_all.sh） ----------
{
  const TA = (f) => path.join(W, "..", "kxr_terrain_aware", "data", "raw", f);
  const TJ = (f) => (fs.existsSync(TA(f)) ? JSON.parse(fs.readFileSync(TA(f))) : null);
  const fwdOf = (d) => { if (!d) return null; const g = d.segments.find((x) => x.segment === "FORWARD"); return { F: g ? g.achieved_mean[0] : null, fall: d.fall_rate_any }; };
  const TS = {};
  ROB7.forEach(([R]) => {
    const e = { pre: {}, ab: {} };
    ["rough", "slope_up", "stairs_up", "stairs_down"].forEach((t) => { e.pre[t] = fwdOf(TJ(`tr_${R}_pre_${t}.json`)); e.ab[t] = fwdOf(TJ(`tr_${R}_tsAB_3000_${t}.json`)); });
    e.pre.flat = fwdOf(TJ(`sc_${R}_pre.json`)); e.ab.flat = fwdOf(TJ(`sc_${R}_tsAB_3000.json`));
    TS[R] = e;
  });
  const anyAB = ROB7.some(([R]) => TS[R].ab.slope_up);
  if (anyAB) {
    const s = content("段 3 の結果：地形に気づく方策（A+B）で 3000 回追加学習（難しさ 0.8・16 体）");
    const T = [["slope_up", "上り坂"], ["stairs_up", "上り階段"], ["stairs_down", "下り階段"], ["rough", "でこぼこ"], ["flat", "平地"]];
    const cell = (a, b) => { const f = (e) => (e && e.F !== null ? `${e.F.toFixed(2)}・${pc(e.fall)}` : "—"); return `${f(a)} → ${f(b)}`; };
    const rows = [["機種（学習前 → A+B）", ...T.map((t) => t[1])]];
    ROB7.forEach(([R]) => rows.push([R, ...T.map(([t]) => cell(TS[R].pre[t], TS[R].ab[t]))]));
    table(s, rows, 0.55, 1.3, 12.2, [2.2, 2.0, 2.0, 2.0, 2.0, 2.0], { fs: 11, rowH: 0.44 });
    bullets(s, M2NOTE.ts_ab || [
      "A+B = 方策の入力に直前 6 ステップの角速度・重力の向き・関節角を足し（101 → 317）、学習中の critic にだけ足元の高さ 77 点を見せる。段 2 の 5000 回後（rough-bp1）から、増えた入力の重みを 0 にして 3000 回追加学習",
      "各マスは前進指令 0.24 m/s での前進速度 m/s・転倒率。学習前も A+B と同じ地形の設定・同じ評価で測り直した（前のページの表とは地形の設定が違う）",
      "段 1〜3 の結果はすべてリンクごとに 1 つの凸包の衝突形状のモデル（次のページ）。詳しい比較は docs/kxr_terrain_aware/kxr_terrain_aware.pptx",
    ], 0.55, 5.0, 12.2, 1.95, 12);
    {
      const s2 = content("段 1〜3 の衝突形状：リンクごとに 1 つの凸包（すき間まで埋まる）");
      vid(s2, "col_kxrl2s-50x60", 0.45, 1.2, 8.3, 4.9, "左 = 見た目、中 = リンクごとの凸包（段 1〜3 の学習）、右 = 部品ごとの凸包（12/27 夜からの学習）。赤 = 1 mm より深いめり込み、橙 = 立った姿勢で重なっていて外していた組");
      bullets(s2, [
        "MuJoCo はメッシュの当たり判定を凸包で取る。eus2mujoco.l がリンクの全部品を 1 つの STL にまとめていたため、サーボと金具のすき間まで埋まった太い形になっていた（kxrl2s 系 31 個）",
        "股や腕の付け根のように胴体と重なる組は、当たり判定から外していた",
        "12/27 夜からは部品ごとの凸包（192 個）で、全部の部品の組を当たり判定の対象にし、1 mm より深いめり込みだけを衝突として学習し直す（docs/kxr_collision）",
      ], 8.95, 1.2, 4.0, 5.6, 12.5);
    }
    for (const [t, n] of [["slope_up", "上り坂"], ["stairs_up", "上り階段"]]) {
      vidGrid(`7 機種の地形歩行（A+B, 段 3）：${n}`, ROB7, (R) => `mj_${R}_tsab_${t}`, (R) => {
        const a = TS[R].pre[t], b = TS[R].ab[t];
        return b ? `前進 ${a && a.F !== null ? a.F.toFixed(2) : "—"} → ${b.F.toFixed(2)} m/s・転倒 ${pc(a ? a.fall : null)} → ${pc(b.fall)}` : "";
      }, "段 3（A+B で 3000 回）後の方策。難しさ 0.8、背中に AtomS3＋ベースつき。キャプションは 学習前 → A+B");
    }
  }
}
vidGrid("irtviewer：EusLisp のモジュールつきモデルで同じ歩行を再生", ROB7, (R) => `irt_${R}_m2`, (R) => `models/${R}.l`,
  "MuJoCo の段 1 の歩行（関節角と胴の位置・姿勢）を models/kxrl2s*.l（ねじ込み脱着モジュールつき）に入れて再生。run_walk_irt.sh");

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
    "ねじ込み脱着モジュールつきの 7 機種のモデル（rcb4robotconfig.l の設定 → EusLisp・URDF・MJCF）",
    ...(M2NOTE.done || ["7 機種とも交互歩行（段 1）と地形（段 2）をゼロから学習"]),
    "MuJoCo と irtviewer（モジュールつき EusLisp モデル）の動画",
  ], 0.8, 2.1, 5.6, 4.6, 13.5);
  card(s, 6.8, 1.3, 6.0, 5.5, "FBF3EE");
  pill(s, "残っていること", 7.05, 1.5, 2.6, HEX.accent5, { h: 0.42, fs: 14 });
  bullets(s, [
    "実機での確認（構成 B の 50 Hz 往復の遅れと欠落、足平を替えた機体の歩行）",
    ...(M2NOTE.todo || []),
    "ファーム・M5 用 .bin の方策はモジュールなしのモデルで学習したもの。新しい方策に入れ替える",
    "足平が広い 70x100 は内側の縁どうしが近い。実機で足どうしが当たらないか確認する",
    "足平の摩擦・柔らかさは標準と同じ値でシミュレーションしている（実物の材質に合わせていない）",
    "斜め方向の歩行は標準 kxrl2s と同じく弱い",
  ], 7.05, 2.1, 5.6, 4.6, 13.5);
}

// ======================================================================
// 付録：モジュールを入れる前のモデルで分かったこと
// ======================================================================
sectionSlide("付録：モジュールを入れる前のモデルで分かったこと", "今の学習の設定（足裏中心の点・歩幅報酬・前進報酬）を決めた経緯。図の数値は旧モデル", "A");
{
  const s = content("【旧モデル】左足が常に前の歩き方になった原因と対策");
  bullets(s, [
    { t: "現象：全方向歩行の方策（ft7）は前進中も左足が常に前（左右差 +81 mm、3 秒で入れ替わり 1 回）", b: true },
    { t: "原因：足の位置を測る点（サイト）が足裏の角にあった。立ち姿勢から一番低い頂点を選んだため、左足は前寄り・右足は後ろ寄りの角になり、左右の足を最初から 8 cm ずらした形が報酬上も有利だった", lv: 1 },
    { t: "対策：サイトを足裏の中心へ移し、歩幅報酬（左右の足の前後差 = 歩幅 × sin(歩行位相)）を追加。足の間隔の罰則は外して自己衝突の罰則で代用", b: true },
    { t: "歩幅 = 0.5 × 指令速度 × 周期 0.6 s（最大 7 cm）。×1 でも ×2 でも 3 秒で 10 回入れ替わる交互歩行になった。今の学習は ×2", lv: 1 },
    { t: "方策を引き継いで追加学習するときの教訓", b: true },
    { t: "観測・行動の基準（立ち姿勢）だけでなく、報酬の基準点もそろえる。足裏中心を基準にした追加学習は、受け継いだ歩き方が左右間隔の罰を受けて前後・横に進まなくなった", lv: 1 },
    { t: "今回はモジュールで脚の長さが変わったので、引き継がずに 7 機種ともゼロから学習した", lv: 1 },
  ], 0.55, 1.3, 12.2, 5.6, 14);
}
{
  const s = content("【旧モデル】地形の追加学習で前進が消えていく → 改善（kxrl2s）");
  const its = [0, 200, 400, 600, 800, 1000, 1300, 1600, 2000, 2500, 3000];
  const flat = [0.183, 0.160, 0.076, 0.015, 0.004, -0.005, 0.002, 0.000, 0.002, 0.000, 0.002];
  const mixed = [0.120, 0.108, 0.074, 0.026, -0.008, -0.007, -0.004, 0.002, 0.005, -0.003, 0.004];
  s.addChart(pres.charts.LINE, [
    { name: "改善前 平地", labels: its.map(String), values: flat },
    { name: "改善前 地形（6 種まぜ・難しさ 0.6）", labels: its.map(String), values: mixed },
    { name: "改善後 平地", labels: its.map(String), values: [0.182, 0.191, 0.190, 0.189, 0.202, 0.208, 0.215, 0.215, 0.218, null, null] },
    { name: "改善後 地形", labels: its.map(String), values: [0.117, 0.127, 0.162, 0.162, 0.160, 0.187, 0.167, 0.210, 0.169, null, null] },
  ], {
    x: 0.45, y: 1.3, w: 7.4, h: 4.6, chartColors: [HEX.accent1, HEX.accent3, HEX.dk2, HEX.accent6], lineSize: 2.5, lineDataSymbolSize: 6, displayBlanksAs: "span",
    showTitle: true, title: "前進指令 0.24 m/s に対する前進速度 (m/s)", titleFontSize: 13, titleFontFace: "+mn-lt", titleColor: HEX.dk2,
    showCatAxisTitle: true, catAxisTitle: "地形の追加学習回数", catAxisTitleFontSize: 11, catAxisLabelFontSize: 10, valAxisLabelFontSize: 10,
    catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt", catAxisTitleFontFace: "+mn-lt", valAxisMinVal: -0.02, valAxisMaxVal: 0.25,
    valGridLine: { color: "D5DCE5", size: 0.5 }, catGridLine: { style: "none" }, showLegend: true, legendPos: "b", legendFontFace: "+mn-lt",
    objectName: nm("chart-terrain-sweep"),
  });
  bullets(s, [
    "16 体同時・同じ指令列で、保存した重みを順に評価（omni_eval.py）",
    "追加学習 200 回あたりまでは地形でも前進（0.11 m/s、転倒 0）。400 回を過ぎると前進がほぼ 0 になる",
    "最終（3000 回）は転ばず、横歩き 0.13 m/s・旋回 0.24 rad/s は残るが、前後には進まない。60x80・70x100 も同じ傾向",
    "地形が難しくなるほど「その場で足踏みして転ばない」ほうが得点になってしまう。KXR-L6 でも見られた慎重すぎる方策の問題",
    { t: "改善後（濃い線）：進んだ速さに比例する報酬を加え、追従の幅を 0.3 m/s に戻すと、2000 回まで平地 0.22・地形 0.17 m/s を保った（16 体平均）", c: HEX.accent6 },
  ], 8.05, 1.35, 4.8, 5.5, 12.5);
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  const sync = [process.env.HOME + "/.local/bin/pptx-video-sync", process.env.HOME + "/.claude/skills/pptx-video-sync/pptx-video-sync"].find((f) => fs.existsSync(f));
  if (sync) require("child_process").execFileSync(sync, [OUT], { stdio: "inherit" });
  console.log("wrote", OUT);
})();
