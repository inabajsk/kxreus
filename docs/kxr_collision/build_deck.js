// 当たり判定をリンクごとから部品ごとへ（12 機種の比較: 歩行中の食い込み・計算時間・学習時間・学習結果）
//   cd ~/kxreus/docs/kxr_collision; tools/render_all.sh <per-body mjcf>; ./build.sh
//   NODE_PATH=<pptxgenjs のある node_modules> SKILL_DIR=<pptx スキル> node build_deck.js [out.pptx]
const pptxgen = require("pptxgenjs");
const fs = require("fs");
const path = require("path");
const { applyTheme } = require(process.env.SKILL_DIR + "/scripts/apply_theme.js");

const W = __dirname;
const OUT = process.argv[2] || path.join(W, "kxr_collision.pptx");
const M = (f) => path.join(W, "media", f);
const has = (f) => fs.existsSync(M(f));

const THEME = {
  name: "kxr collision",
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
pres.title = "当たり判定をリンクごとから部品ごとへ";
pres.author = "Masayuki Inaba";
pres.subject = "MuJoCo collision hulls per link vs per part for 12 KXR robots: walking penetration, compute time, training time and results";
const C = pres.SchemeColor;

// ---------- layouts ----------
const FOOT = "kxreus — 当たり判定をリンクごとから部品ごとへ（12 機種）";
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
const NOTE = J("notes.json") || {};
const TR = J("train.json") || {};
const R12 = [["kxrl4d", "kxrl4d-c（4 足・恐竜）"], ["kxrl4t", "kxrl4t-c（4 足・亀）"], ["kxrl6", "kxrl6-c（6 脚）"], ["kxrl2g", "kxrl2g-s3（2 足・腕）"],
  ["kxra6g", "kxra6g-s3（脚だけで歩く）"], ["kxrl2s", "kxrl2s"], ["kxrl2s-70x100", "kxrl2s-70x100"], ["kxrl2s-60x80", "kxrl2s-60x80"],
  ["kxrl2s-50x80", "kxrl2s-50x80"], ["kxrl2s-40x80", "kxrl2s-40x80"], ["kxrl2s-50x60", "kxrl2s-50x60"], ["kxrl2s-40x50", "kxrl2s-40x50"]];
const ST = {}, BE = {};
R12.forEach(([r]) => { ST[r] = J(`stat_${r}.json`); BE[r] = J(`bench_${r}.json`); });
const pc = (v) => (v === undefined || v === null ? "—" : Math.round(v * 100) + "%");
const f0 = (v) => (v === undefined || v === null ? "—" : v.toFixed(0));
const f2 = (v) => (v === undefined || v === null ? "—" : v.toFixed(2));

// ======================================================================
{
  const s = pres.addSlide({ masterName: "TITLE_DARK" });
  s.addText("当たり判定を、リンクごとから部品ごとへ", { placeholder: "title" });
  s.addText("学習用の MJCF（eus2mujoco.l）で、リンク全体を 1 つの凸包にしていたのを、サーボ・フレームなど部品ごとの凸包に分ける\n12 機種で、歩行中の食い込み・計算時間・学習時間・学習の結果を比べる　2026-12-27", { placeholder: "body" });
}
{
  const s = content("何が起きていたか: リンク全体の凸包は、すき間まで埋まった太い形になる");
  if (fs.existsSync(M("col_kxrl2g.png"))) fit(s, "col_kxrl2g.png", 0.5, 1.25, 12.3, 3.3);
  bullets(s, [
    "MuJoCo はメッシュの当たりを、そのメッシュを包む凸の形（凸包）で取る。eus2mujoco.l はリンクの部品を全部 1 つの STL にまとめていたので、当たりはリンク全体の凸包になっていた（今日 8356f97 でモデルを作り直したときから。前の URDF 経由の MJCF は部品ごと）",
    "kxrl2g-s3 の胴（中央の橙）: 腰のサーボの下面 z = −3.6 cm まで、腰の幅 ±4.9 cm いっぱいに埋まる。股の金具は実物ではサーボを挟んでいるのに、凸包には 1.6 cm 食い込む → 学習ではこの組を当たり判定から外していた",
    "部品ごと（右）: 胴は 36 個の凸包。股とは接するだけ（0 mm）で、外す組はなくなる。膝と胴のすき間は 3.7 → 3.9 cm",
  ], 0.6, 4.7, 12.1, 2.3, 13);
}
{
  const s = content("12 機種の比較: 当たり判定の数・歩行中の食い込み・計算時間");
  const rows = [["機種", "凸包の数\nリンク → 部品", "立ち姿勢で外す組\nリンク → 部品", "歩行中に食い込む\nコマ（リンク → 部品）", "外した組の重なり\n（リンク → 部品）", "mj_forward µs\nリンク → 部品", "時間の比"]];
  R12.forEach(([r, n]) => {
    const st = ST[r], be = BE[r];
    rows.push([n,
      be ? `${be.link.geoms} → ${be.part.geoms}` : "—",
      be ? `${be.link.excludes} → ${be.part.excludes}` : "—",
      st ? `${pc(st.A.active)} → ${pc(st.B.active)}` : "—",
      st ? `${pc(st.A.excl)} → ${pc(st.B.excl)}` : "—",
      be ? `${f0(be.link.forward_us_median)} → ${f0(be.part.forward_us_median)}` : "—",
      be ? `×${(be.part.forward_us_median / be.link.forward_us_median).toFixed(2)}` : "—"]);
  });
  table(s, rows, 0.5, 1.25, 12.3, [2.6, 1.6, 1.7, 1.75, 1.75, 1.6, 1.3], { fs: 10.5, rowH: 0.36 });
  txt(s, NOTE.table || "食い込み = 学習で当たりを見る組（別の部位どうし）が 1 mm より深く重なっているコマの割合。歩行は各機種の今の方策の記録（前・後・左・右・斜め・旋回・停止、24 秒）を運動学的に再生。mj_forward は CPU 1 スレッドの中央値（順運動学 + 当たり判定 + 接触）",
    0.5, 6.35, 12.3, 0.6, { fontSize: 10.5, color: HEX.accent6 });
}
// 動画: 2 機種ずつ
for (let p = 0; p < 6; p++) {
  const grp = R12.slice(p * 2, p * 2 + 2);
  const s = content(`歩行中の当たり判定（${p + 1}/6）: 見た目 ｜ リンクごと ｜ 部品ごと`);
  grp.forEach(([r, n], i) => {
    const y = 1.15 + i * 2.88;
    vid(s, `col_${r}`, 0.4, y, 8.7, 2.85, "");
    const be = BE[r], st = ST[r];
    txt(s, n, 9.3, y + 0.1, 3.6, 0.4, { fontSize: 15, bold: true, color: HEX.dk1 });
    const lines = be ? [
      `凸包の数: ${be.link.geoms} → ${be.part.geoms}`,
      `立ち姿勢で外す組: ${be.link.excludes} → ${be.part.excludes}`,
      `外した組の重なり（歩行中）: ${st ? pc(st.A.excl) : "—"} → ${st ? pc(st.B.excl) : "—"}`,
      `mj_forward: ${f0(be.link.forward_us_median)} → ${f0(be.part.forward_us_median)} µs（×${(be.part.forward_us_median / be.link.forward_us_median).toFixed(2)}）`,
    ] : ["（データなし）"];
    bullets(s, lines, 9.3, y + 0.55, 3.6, 2.2, 11.5);
  });
  txt(s, "赤 = 学習で押し合う食い込み（> 1 mm）、橙 = 立ち姿勢から重なっているので学習では外していた組。歩行は今の方策の記録を運動学的に再生", 0.55, 6.85, 12.2, 0.3, { fontSize: 11, color: HEX.accent6 });
}
// 学習時間と結果
{
  const s = content("学習の時間と結果: 同じ GPU・同じ台数で、リンクごと → 部品ごと");
  const rows = [["機種", "GPU", "1 回の学習 s\nリンク → 部品", "前進 m/s", "横 m/s", "旋回 rad/s", "転倒", "食い込み"]];
  R12.forEach(([r, n]) => {
    const t = TR[r];
    if (!t) { rows.push([n, "—", "—", "—", "—", "—", "—", "—"]); return; }
    const ar = (a, b, f) => `${a === undefined || a === null ? "—" : f(a)} → ${b === undefined || b === null ? "—" : f(b)}`;
    rows.push([n, t.gpu || "—", ar(t.link.s_it, t.part.s_it, (v) => v.toFixed(2)), ar(t.link.fwd, t.part.fwd, (v) => v.toFixed(2)),
      ar(t.link.lat, t.part.lat, (v) => v.toFixed(2)), ar(t.link.turn, t.part.turn, (v) => v.toFixed(2)), ar(t.link.fall, t.part.fall, pc), ar(t.link.pen, t.part.pen, pc)]);
  });
  table(s, rows, 0.5, 1.25, 12.3, [2.4, 1.4, 1.6, 1.45, 1.45, 1.45, 1.25, 1.3], { fs: 10.5, rowH: 0.36 });
  txt(s, NOTE.train || "（朝までの学習の結果を入れる）", 0.5, 6.35, 12.3, 0.6, { fontSize: 10.5, color: HEX.accent6 });
}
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
