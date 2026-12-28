// 12 機種の歩行を、body の部品ごとの凸包のモデルで学習し直して良くする（2026-12-28）
//   機械の割り振り・時間の流れ・強化学習での当たり判定のしかた・始める前の評価・学習曲線・崩れた原因と直し方
//   cd ~/kxreus/docs/kxr_retrain; ./build.sh
const pptxgen = require("pptxgenjs");
const fs = require("fs");
const path = require("path");
const { applyTheme } = require(process.env.SKILL_DIR + "/scripts/apply_theme.js");

const W = __dirname;
const OUT = process.argv[2] || path.join(W, "kxr_retrain.pptx");
const M = (f) => path.join(W, "media", f);
const has = (f) => fs.existsSync(M(f));

const THEME = {
  name: "kxr retrain",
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
pres.title = "12 機種の歩行を新しい体のモデルで学習し直す";
pres.author = "Masayuki Inaba";
pres.subject = "Retraining 12 KXR walking policies on body-based part hulls: machines, timeline, collision handling in RL, before-evaluation, learning curves";
const C = pres.SchemeColor;

// ---------- layouts ----------
const FOOT = "kxreus — 12 機種の歩行を新しい体のモデルで学習し直す（2026-12-28）";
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
const R12 = [["kxrl4d", "kxrl4d（4 足・恐竜）"], ["kxrl4t", "kxrl4t（4 足・亀）"], ["kxrl6", "kxrl6（6 脚）"], ["kxrl2g", "kxrl2g（2 足・腕）"],
  ["kxra6g-leg", "kxra6g-leg（脚だけで歩く）"], ["kxrl2s", "kxrl2s"], ["kxrl2s-70x100", "kxrl2s-70x100"], ["kxrl2s-60x80", "kxrl2s-60x80"],
  ["kxrl2s-50x80", "kxrl2s-50x80"], ["kxrl2s-40x80", "kxrl2s-40x80"], ["kxrl2s-50x60", "kxrl2s-50x60"], ["kxrl2s-40x50", "kxrl2s-40x50"]];
const BE = (r, t) => J(`spark/before/${r}_${t}.json`);
const seg = (j, n) => (j ? j.segments.find((s) => s.segment === n) : null);
const f2 = (v) => (v === undefined || v === null ? "—" : v.toFixed(2));
const pc = (v) => (v === undefined || v === null ? "—" : Math.round(v * 100) + "%");
const CURV = Object.assign({}, J("curves_spark1.json") || {}, J("curves_spark2.json") || {});
// retrain.log: "MM-DD HH:MM:SS :host what"
const LOG = fs.existsSync(D("retrain.log")) ? fs.readFileSync(D("retrain.log"), "utf8").split("\n").filter(Boolean) : [];

// ======================================================================
{
  const s = pres.addSlide({ masterName: "TITLE_DARK" });
  s.addText("12 機種の歩行を、新しい体のモデルで学習し直す", { placeholder: "title" });
  s.addText("当たり判定を EusLisp の body から作った部品ごとの凸包に替え、保存してある方策から始めて、速く・少ないエネルギーで・なめらかに、地形では上り下りを見分けて歩くように追加学習する\n途中経過（spark1・spark2 の昨夜からの結果）　2026-12-28", { placeholder: "body" });
}
// ---------------- 構成 ----------------
{
  const s = content("システムの構成: 手元の EusLisp が 4 台の GPU に学習を割り振る");
  box(s, 0.5, 1.3, 3.6, 2.3, "手元 (U2004)", "EusLisp\nkxr-train-model.l: URDF・MJCF を書き出す\nkxr-rl.l: 送る・学習・評価・取ってくる\nretrain2.l: 機械ごとのキュー\n（retrain.log に時刻を書く）", HEX.accent3, { sfs: 11 });
  const hosts = [["hatori", "RTX 4080 SUPER 16 GB\n2048 環境（メモリの都合）", HEX.accent2], ["ina-24 GPU0", "RTX PRO 6000 96 GB\n4096 環境（GPU1 は khi の仕事）", HEX.accent2],
    ["spark1", "GB10（hatori の半分ほどの速さ）\n4096 環境", HEX.accent4], ["spark2", "GB10\n4096 環境", HEX.accent4]];
  hosts.forEach(([t, sub, c], i) => {
    const y = 1.15 + i * 1.07;
    box(s, 5.3, y, 3.4, 0.95, t, sub, c, { sfs: 10 });
    arrow(s, 4.15, 2.45, 5.25, y + 0.47, "", HEX.accent6, { lw: 1.5 });
  });
  box(s, 9.3, 1.3, 3.6, 3.1, "各機械の中", "walking-kxr-rl\nmjlab + MuJoCo Warp（GPU で 4096 体を同時に）\nrsl_rl の PPO\ntrain.py → model_*.pt\nomni_eval.py: 全方向の 8 区間 24 秒を評価・動画・qpos\nts_any.sh: 地形 A+B\neval_any.sh: 平地の評価", HEX.accent1, { sfs: 10.5 });
  arrow(s, 8.75, 2.8, 9.25, 2.8, "", HEX.accent6, { lw: 1.5 });
  bullets(s, [
    "モデル（urdfs・mjcf）と学習のコード（env_cfgs.py・rewards.py）は手元から rsync で送る。ジョブは gpu-ledger の台帳に書いて起動（hatori・ina-24）",
    "06:36 から hatori が落ちてつながらない（ina-24 も hatori を通る）。08:30 から、hatori・ina-24 の残りも spark1・spark2 で回す（vLLM と dreamzero は了承を得て止めた）",
  ], 0.5, 5.65, 12.3, 1.3, 12.5);
}
// 機械の割り振りと時間の流れ（retrain.log から）
{
  const s = content("12 機種をどの機械で回したか: 時間の流れ（retrain.log から）");
  const NOW = new Date(); const nowH0 = (NOW.getDate() - 28) * 24 + NOW.getHours() + NOW.getMinutes() / 60;
  const t0h = 0.25, t1h = Math.ceil(nowH0 + 0.25);
  const X0 = 1.7, X1 = 12.9, Y0 = 1.35, RH = 1.25;
  const tx = (h) => X0 + ((h - t0h) / (t1h - t0h)) * (X1 - X0);
  const hostsL = [":hatori", ":ina24", ":spark1", ":spark2"];
  for (let h = Math.ceil(t0h); h <= t1h; h++) {
    s.addShape(pres.shapes.LINE, { x: tx(h), y: Y0 - 0.05, w: 0, h: RH * 4 + 0.05, line: { color: "D5DBE3", width: 0.75 }, objectName: nm("grid") });
    txt(s, `${h}:00`, tx(h) - 0.3, Y0 + RH * 4 + 0.02, 0.6, 0.25, { fontSize: 9, color: HEX.accent6, align: "center" });
  }
  hostsL.forEach((hn, i) => txt(s, hn.slice(1), 0.45, Y0 + i * RH + 0.35, 1.2, 0.3, { fontSize: 12, bold: true }));
  const open = {};
  const hhmm = (l) => { const m = l.match(/^(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)/); return (+m[2] - 28) * 24 + +m[3] + m[4] / 60 + m[5] / 3600; };
  const bars = [];
  LOG.forEach((l) => {
    if (!/^\d\d-28/.test(l)) return;
    const t = hhmm(l);
    let m = l.match(/ (:\w+) (bf2?-[\w-]+|bb-[\w-]+) started/);
    if (m) { open[m[1] + m[2]] = { h: m[1], job: m[2], t }; return; }
    m = l.match(/ (:\w+) terrain-AB ([\w-]+) started/);
    if (m) { open[m[1] + "T" + m[2]] = { h: m[1], job: "地形 " + m[2].replace("kxrl2s", "l2s").replace("kxr", ""), t, terrain: true }; return; }
    m = l.match(/ (:\w+) (bf2?-[\w-]+|bb-[\w-]+) evaluated/) || l.match(/ (:\w+) terrain-AB ([\w-]+) evaluated/);
    if (m) {
      const k = open[m[1] + m[2]] ? m[1] + m[2] : m[1] + "T" + m[2];
      if (open[k]) { bars.push(Object.assign({}, open[k], { t1: t })); delete open[k]; }
      return;
    }
    if (/ bb- .*stopped/.test(l)) { for (const k of Object.keys(open)) if (/^bb-/.test(open[k].job)) { bars.push(Object.assign({}, open[k], { t1: t, stopped: true })); delete open[k]; } return; }
    m = l.match(/ (:\w+) (?:terrain-AB )?([\w-]+) stopped/);
    if (m) { for (const k of Object.keys(open)) if (open[k].h === m[1] && open[k].terrain) { bars.push(Object.assign({}, open[k], { t1: t, stopped: true })); delete open[k]; } }
  });
  const nowH = nowH0;
  for (const k of Object.keys(open)) bars.push(Object.assign({}, open[k], { t1: nowH, running: true }));
  bars.forEach((b) => {
    const i = hostsL.indexOf(b.h); if (i < 0) return;
    const dur = b.t1 - b.t; const fail = !b.running && dur < 5 / 60;
    const lane = b.terrain ? 0.62 : 0.12;
    const col = b.stopped ? "B8BEC6" : fail ? "E3B4AE" : b.running ? HEX.accent1 : b.terrain ? HEX.accent4 : HEX.accent2;
    const x = tx(b.t), w = Math.max(0.05, tx(b.t1) - tx(b.t));
    s.addShape(pres.shapes.RECTANGLE, { x, y: Y0 + i * RH + lane, w, h: 0.45, fill: { color: col }, line: { color: "FFFFFF", width: 0.5 }, objectName: nm("bar") });
    if (w > 0.55) txt(s, b.job.replace("kxrl2s", "l2s"), x + 0.03, Y0 + i * RH + lane + 0.08, w - 0.05, 0.3, { fontSize: 8.5, color: "FFFFFF", bold: true });
  });
  s.addShape(pres.shapes.LINE, { x: tx(6.6), y: Y0, w: 0, h: RH * 2, line: { color: HEX.accent5, width: 2, dashType: "dash" }, objectName: nm("down") });
  txt(s, "06:36 hatori が落ちる", tx(6.6) + 0.05, Y0 + 0.02, 2.0, 0.25, { fontSize: 9, color: HEX.accent5, bold: true });
  pill(s, "平地", 1.7, 6.75, 0.8, HEX.accent2, { h: 0.26, fs: 9.5 }); pill(s, "地形 A+B", 2.6, 6.75, 1.0, HEX.accent4, { h: 0.26, fs: 9.5 });
  pill(s, "今動いている", 3.7, 6.75, 1.2, HEX.accent1, { h: 0.26, fs: 9.5 }); pill(s, "崩れて止めた", 5.0, 6.75, 1.2, "B8BEC6", { h: 0.26, fs: 9.5 });
  pill(s, "つながらず失敗", 6.3, 6.75, 1.4, "E3B4AE", { h: 0.26, fs: 9.5 });
  txt(s, "上の段 = 平地の学習と評価（bf- は保存した方策から 1500〜2000 回）、下の段 = 地形の A+B（3000 回）", 7.9, 6.72, 5.0, 0.3, { fontSize: 9.5, color: HEX.accent6 });
}
// ---------------- 当たり判定 ----------------
{
  const s = content("強化学習での当たり判定: ふつうのやり方（MuJoCo・mjlab・Isaac Lab）");
  table(s, [
    ["", "ふつうのやり方", "このやり直しで行ったこと"],
    ["当たる形", "球・カプセル・箱などの単純な形か、メッシュの凸包。リンクに 1〜数個", "EusLisp の body（サーボ・フレーム・基板）ごとの凸包。74〜192 個（6 mm 未満の部品は入れない）"],
    ["当たる組の決め方", "MuJoCo: geom の contype / conaffinity のビットで決まる。関節でつながる親子の body は既定で当てない。<exclude> で体の組を外し、<pair> で組を足す\nIsaac Lab（PhysX）: ロボットごとに enabled_self_collisions で自己衝突を入れるか切る。歩行の例では切ってあるものが多い", "床と全部の部品が当たる。別の body の部品どうしも全部当てる（ビットを 1 つ共有）。親子の組も <pair> で足して当てる（kxrl2g で 3109 組）"],
    ["許す深さ", "ふつうは考えない（凸包が重なる組は <exclude> で外す）", "凸包は U 字の金具の中まで埋まるので、関節を範囲いっぱいに動かして（各関節 13 段 + 乱数 200 通り）凸包どうしが食い込む最大の深さを測り、それ + 1 mm を <pair gap> にする。ほかの組は 1 mm。gap より浅い重なりは力を出さない"],
    ["罰", "Isaac Lab: undesired_contacts（決めた体の接触力がしきい値を超えた数 × 重み）\nmjlab: self_collision_cost（胴の下の体どうしの接触）", "mjlab の self_collision_cost: 胴の部分木どうしの接触で 0.05 N を超えたものの数 × 重み −2.0（→ 08:20 から −0.5）"],
    ["計算", "GPU で数千体を同時に。広い判定（外接する箱）→ 細かい判定（凸どうしは GJK / EPA、単純な形どうしは式）", "MuJoCo Warp で 4096 体。地形は高さの場（hfield）で、1 組 50 点まで（凸包が多いと超えて警告が出る → 格子を 4 cm に粗くする）"],
  ], 0.45, 1.2, 12.45, [1.7, 5.0, 5.75], { fs: 10, rowH: 0.5 });
}
{
  const s = content("全部の部品の組を当てると何が起きたか: 「すぐ転ぶ」ほうが得になった");
  const tr = [["項（1 エピソードの合計）", "kxrl2g 歩いている頃（16050 回目）", "崩れた後（17490 回目）"],
    ["エピソードの長さ（最大 1000）", "897", "19"], ["速さの追従（+）", "+0.56", "+0.01"], ["立ち姿勢（+）", "+0.79", "+0.02"],
    ["自己衝突の罰", "−5.43", "−0.06"], ["腕の速さの罰", "−0.95", "−0.005"], ["動作の急な変化の罰", "−0.65", "−0.003"], ["転倒の罰", "−0.03", "−0.20"], ["合計", "−109.5", "−5.2"]];
  table(s, tr, 0.5, 1.25, 7.2, [3.0, 2.3, 1.9], { fs: 11, rowH: 0.42 });
  bullets(s, [
    "歩き続けると自己衝突の罰が積もり、良い報酬（+1.5）よりずっと大きくなる。すぐ転ぶと罰は転倒の −0.2 だけ → 方策はすぐ転ぶほうを覚えた（kxrl2g・kxrl2s-50x60・-40x50・-40x80）",
    "改良の罰を入れる前の学習（pb-l2g、前の版の部品ごとの凸包）でも同じ崩れが始まっていた → 原因は「全部の組を当てる」規則と罰の釣り合い",
    "前の方策の歩きを新しいモデルで関節だけ再生すると、罰を受ける自己衝突は 0。学習中の動き（探索のゆらぎ・押し合い）で出る",
    { t: "直し方（08:20 から）: 自己衝突の罰の重み −2.0 → −0.5、転倒の罰を 10 倍（KXR_SELFCOL_W=0.5、KXR_TERM_SCALE=10）。kxrl2g でやり直すと、エピソードは 986 歩まで歩き切っている", b: true },
  ], 7.95, 1.25, 4.95, 5.6, 12.5);
}
// ---------------- 改良の中身 ----------------
{
  const s = content("改良の中身: 速く・少ないエネルギーで・腕を振り回さず・膝を曲げすぎず・なめらかに");
  table(s, [["報酬に足した項（環境変数）", "中身", "重み"],
    ["KXR_OMNI_RANGE", "指令の速さの範囲 0.3 → 0.4（評価は 0.8 倍の速さで歩かせる）", "—"],
    ["KXR_ENERGY_W（energy）", "サーボが出す力学的な仕事率 Σ|τ·q̇|（W）", "−0.02"],
    ["KXR_ARM_VEL_W（arm_vel）", "腕の関節の速さ Σq̇²", "−0.05"],
    ["KXR_KNEE_W（knee_overbend）", "膝が立ち姿勢から 0.25 rad（14°）より曲がった分の 2 乗", "−2.0"],
    ["KXR_SMOOTH_SCALE", "動作の急な変化（action_rate）と関節の加速度の罰を 2 倍", "×2"],
    ["KXR_SELFCOL_W / KXR_TERM_SCALE", "自己衝突の罰を弱め、転倒の罰を強める（上のスライド）", "0.5 / ×10"]],
    0.5, 1.25, 12.3, [3.4, 7.3, 1.6], { fs: 11, rowH: 0.42 });
  bullets(s, [
    "腕: 前の方策の記録では、2 足の腕の関節の速さ（RMS）は脚の約半分（kxrl2g 0.55 rad/s、脚 1.4 rad/s）。4 Hz より速い成分は 2〜3% で、細かい振動ではなく大きく振り回していた。腕を止めておく理由が報酬になかったため（体のヨーを打ち消す振りではない）",
    "膝: kxrl2g は平均 24〜31°曲げ、歩くたびに 56〜72°動かしていた。kxrl2s は浅い（−6〜−8°）",
    "地形の A+B: 直近 6 歩の IMU・重力の向き・関節角を方策に見せ（上りか下りかに気づける）、価値の見積もりだけに足もとの高さを見せる。5 機種（kxrl4d・kxrl4t・kxrl6・kxrl2g・kxra6g-leg）にも広げた",
  ], 0.5, 4.35, 12.3, 2.6, 12.5);
}
// ---------------- 始める前の評価 ----------------
{
  const s = content("始める前の方策を新しい体のモデルで評価: 平地・上り坂・上り階段（spark1・spark2）");
  const rows = [["機種", "前 m/s", "後 m/s", "横 m/s", "旋回 rad/s", "平地の転倒", "上り坂 前 m/s", "上り坂 転倒", "上り階段 前 m/s", "上り階段 転倒"]];
  R12.forEach(([r, n]) => {
    const fl = BE(r, "flat"), sl = BE(r, "slope_up"), st = BE(r, "stairs_up");
    const a = (j, k, i) => { const x = seg(j, k); return x ? f2(x.achieved_mean[i]) : "—"; };
    rows.push([n, a(fl, "FORWARD", 0), a(fl, "BACKWARD", 0), a(fl, "LEFT", 1), a(fl, "TURN LEFT", 2), fl ? pc(fl.fall_rate_any) : "—",
      a(sl, "FORWARD", 0), sl ? pc(sl.fall_rate_any) : "—", a(st, "FORWARD", 0), st ? pc(st.fall_rate_any) : "—"]);
  });
  table(s, rows, 0.4, 1.15, 12.5, [2.45, 0.95, 0.95, 0.95, 1.05, 1.05, 1.25, 1.15, 1.35, 1.35], { fs: 10, rowH: 0.36 });
  txt(s, "指令: 前・後・横は 0.24 m/s（範囲 0.3 の 0.8 倍）、旋回 0.24 rad/s。地形は難しさ 0.8（kxrl2s 系は段 35 mm × 0.8 = 28 mm、坂 0.33 × 0.8。ほかの 5 機種は段 12 mm × 0.8、坂 0.36 × 0.8）。kxrl2s 系の地形は rough-bp1（地形で学習した方策）、ほかは平地の方策のまま。転倒 = 16 体のうち 24 秒の間に一度でも転んだ割合",
    0.45, 6.15, 12.4, 0.8, { fontSize: 10, color: HEX.accent6 });
}
for (let p = 0; p < 6; p++) {
  const grp = R12.slice(p * 2, p * 2 + 2);
  const s = content(`始める前: 平地の全方向歩行（${p + 1}/6）: 見た目 ｜ 学習で使う当たり判定と接触点`);
  grp.forEach(([r, n], i) => {
    const x = 0.4 + i * 6.3;
    vid(s, `before_${r}`, x, 1.2, 6.2, 3.4, "");
    const fl = BE(r, "flat"); const wk = J(`before_${r}.json`);
    txt(s, n, x, 4.55, 6.2, 0.4, { fontSize: 15, bold: true });
    bullets(s, fl ? [
      `前 ${f2(seg(fl, "FORWARD").achieved_mean[0])} ／ 後 ${f2(seg(fl, "BACKWARD").achieved_mean[0])} ／ 横 ${f2(seg(fl, "LEFT").achieved_mean[1])} m/s、転倒 ${pc(fl.fall_rate_any)}`,
      wk ? `当たり判定の凸包 ${wk.ncoll}、床との接触 1 コマ平均 ${wk.floor_contacts_mean.toFixed(1)} 点、自己衝突のあるコマ ${pc(wk.self_contact_frames)}` : "",
    ].filter(Boolean) : ["（データなし）"], x, 4.95, 6.2, 1.5, 12);
  });
  txt(s, "保存してある方策（kxrl2s 系は alt-bp1、ほかは omni-bp1 / leg-v1）を新しい MJCF で歩かせた記録を、学習と同じ当たり判定の規則で再生。前・後・左・右・斜め・左旋回・右旋回・停止を 3 秒ずつ", 0.5, 6.6, 12.3, 0.4, { fontSize: 11, color: HEX.accent6 });
}
for (const T of ["stairs_up", "slope_up"]) {
  for (let p = 0; p < 2; p++) {
    const grp = R12.slice(p * 6, p * 6 + 6);
    const s = content(`始める前: ${T === "stairs_up" ? "上り階段" : "上り坂"}（${p + 1}/2）`);
    grp.forEach(([r, n], i) => {
      const x = 0.4 + (i % 3) * 4.2, y = 1.15 + Math.floor(i / 3) * 2.85;
      const j = BE(r, T); const f = seg(j, "FORWARD");
      vid(s, `ev_before_${r}_${T}`, x, y, 4.1, 2.45, "");
      txt(s, `${n}　前 ${f ? f2(f.achieved_mean[0]) : "—"} m/s、転倒 ${j ? pc(j.fall_rate_any) : "—"}`, x, y + 2.42, 4.1, 0.3, { fontSize: 10.5, bold: true, align: "center" });
    });
  }
}
// ---------------- 学習曲線 ----------------
function curveChart(s, keys, field, x, y, w, h, title, colors) {
  const data = keys.filter((k) => CURV[k]).map((k) => ({ name: k, labels: CURV[k].map((r) => String(r.it - CURV[k][0].it)), values: CURV[k].map((r) => (r[field] === undefined ? 0 : r[field])) }));
  if (!data.length) { txt(s, "（記録なし）", x, y, w, 0.4); return; }
  const n = Math.max(...data.map((d) => d.labels.length));
  data.forEach((d) => { while (d.values.length < n) { d.values.push(d.values[d.values.length - 1]); d.labels.push(""); } });
  s.addChart(pres.charts.LINE, data, { x, y, w, h, showTitle: true, title, titleFontSize: 12, titleFontFace: "+mn-lt", showLegend: true, legendPos: "b", legendFontSize: 9, legendFontFace: "+mn-lt",
    chartColors: colors, lineSize: 1.5, lineDataSymbol: "none", catAxisLabelFontSize: 8, valAxisLabelFontSize: 9, catAxisLabelFrequency: Math.ceil(n / 8),
    catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt", valGridLine: { color: "E2E6EC", size: 0.5 }, catGridLine: { style: "none" },
    catAxisTitle: "追加学習の回数", showCatAxisTitle: true, catAxisTitleFontSize: 9, objectName: nm("chart") });
}
{
  const s = content("学習曲線（spark1・spark2）: エピソードの長さ（1000 = 24 秒歩き切る）");
  curveChart(s, ["bf-l6", "bf-l4t", "pb-l6"], "Mean episode length", 0.4, 1.15, 6.2, 2.85, "kxrl6・kxrl4t（崩れなかった）", ["2F7DBF", "3E9B6E", "9AA5B1"]);
  curveChart(s, ["bf-l2g", "pb-l2g", "bf2-l2g", "bf-l2s-40x80"], "Mean episode length", 6.7, 1.15, 6.2, 2.85, "kxrl2g・kxrl2s-40x80（bf- は崩れた、bf2 は直した後）", ["C8463D", "9AA5B1", "E8772E", "8C5CC7"]);
  curveChart(s, ["bf-l2g", "pb-l2g", "bf2-l2g"], "self_collisions", 0.4, 4.1, 6.2, 2.8, "kxrl2g の自己衝突の罰（1 エピソードの合計）", ["C8463D", "9AA5B1", "E8772E"]);
  curveChart(s, ["bf-l6", "bf-l4t", "bf2-l2g"], "arm_vel", 6.7, 4.1, 6.2, 2.8, "腕の速さの罰（腕のある kxrl2g、ほかは 0）", ["2F7DBF", "3E9B6E", "E8772E"]);
}
{
  const s = content("学習の回数と時間（spark1・spark2 の分）");
  const rows = [["ジョブ", "機種", "回数（保存した方策から）", "1 回の時間 s", "最後のエピソードの長さ", "最後の報酬", "状態"]];
  const meta = { "bf-l6": ["kxrl6", "崩れず"], "bf-l4t": ["kxrl4t", "崩れず"], "bf-l2s-40x80": ["kxrl2s-40x80", "崩れた → bf2 でやり直す"], "bf-l2g": ["kxrl2g", "崩れた"],
    "bf2-l2g": ["kxrl2g", "直した後（学習中）"], "pb-l6": ["kxrl6", "前の版の凸包・改良なし（昨夜）"], "pb-l2g": ["kxrl2g", "前の版の凸包・改良なし（崩れ始めて止めた）"], "pb-l2s-40x80": ["kxrl2s-40x80", "前の版の凸包（止めた）"] };
  Object.keys(meta).forEach((k) => {
    const c = CURV[k]; if (!c) return; const a = c[0], b = c[c.length - 1];
    rows.push([k, meta[k][0], `${a.it} → ${b.it}（+${b.it - a.it}）`, f2(b["Iteration time"]), String(Math.round(b["Mean episode length"] || 0)), (b["Mean reward"] || 0).toFixed(1), meta[k][1]]);
  });
  table(s, rows, 0.45, 1.2, 12.4, [1.5, 1.6, 2.4, 1.2, 1.9, 1.2, 2.6], { fs: 10.5, rowH: 0.4 });
  txt(s, "1 回 = 4096 体 × 24 歩ぶんのシミュレーションと PPO の更新。spark は vLLM・dreamzero と GPU を分け合っていたので遅め（止めた後は速くなる見込み）", 0.45, 5.4, 12.4, 0.6, { fontSize: 10.5, color: HEX.accent6 });
}
{
  const s = content("学習の地形を irtviewer で見る: kxr-terrain.l");
  ["tr_stairs.png", "tr_slope.png", "tr_grid.png"].forEach((f, i) => { if (has(f)) fit(s, f, 0.4 + i * 4.2, 1.2, 4.1, 2.75); });
  txt(s, "上り階段（kxrl2s 用、難しさ 0.8）　　　　　　　上り坂（中央がくぼみ）　　　　　　　　　　学習の地形の並び（7 種類 × 難しさ）", 0.5, 3.95, 12.3, 0.3, { fontSize: 10.5, color: HEX.accent6 });
  code(s, ";; irteusgl で\n(load \"kxr-terrain.l\")\n(kxr-terrain-objects :stairs-up :difficulty 0.8 :preset :l2s)  ; 今の objects に地形を足す（前の地形は外す）\n(kxr-terrain-objects :slope-up :difficulty 1.0)             ; 別の地形に替える\n(kxr-terrain-objects nil)                                   ; 地形を外す\n(setq tr (kxr-terrain :rough :difficulty 0.5))              ; body のリストだけ作る\n(objects (append (list *robot*) tr))                        ; ロボットと一緒に objects で登録\n(kxr-terrain-grid :preset :l2s :difficulties '(0.5 1.0))    ; 学習の地形の並びを全部", 0.5, 4.35, 8.2, 2.55, 10.5);
  bullets(s, [
    "種類: :flat :slope-up :slope-down :rough :waves :stairs-up :stairs-down",
    "大きさは walking-kxr-rl の terrain.py と mjlab の地形の式と同じ（1 m のタイル、縁 5 cm、中央の平らな所 30 cm）",
    ":preset :default（段 12 mm）か :l2s（段 35 mm、踏み面 12 cm、坂 0.33）。:stair :tread :slope などで個別にも変えられる",
    "ロボットの立つ中央の面が z = 0 になる",
  ], 8.9, 4.35, 4.0, 2.6, 11);
}
{
  const s = content("今の状態とこれから");
  bullets(s, (J("notes.json") || {}).status || [
    "spark1: kxrl6 を平地の後で評価 → kxrl6 の地形 A+B → kxrl2s-40x80 の平地をやり直し → kxrl2s・-60x80・-50x80・-70x100 の地形 A+B → kxrl2s 系 4 機種の平地",
    "spark2: kxrl2g の平地をやり直し中（直した後、986 歩まで歩き切る）→ kxrl2g・kxrl4t の地形 → kxrl4t の評価 → kxrl2s-50x60・-40x50 の平地 → kxrl2s 系 3 機種の地形 → kxrl4d・kxra6g-leg の平地と地形",
    "hatori が戻ったら、hatori・ina-24 に残っている結果（平地 bf- 6 機種、地形 3 機種）を取り出し、残りを 4 台で分け直す",
    "全部が終わったら、前と後の動画（見た目 ｜ 学習で使う当たり判定）、学習曲線、速さ・上れた高さ・エネルギー・腕の動き・膝の曲げを比べるスライドに作り直す",
    "地形は irtviewer でも見られる: (load \"kxr-terrain.l\") (kxr-terrain-objects :stairs-up :difficulty 0.8 :preset :l2s)",
  ], 0.6, 1.3, 12.1, 5.6, 14);
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  const sync = [process.env.HOME + "/.local/bin/pptx-video-sync", process.env.HOME + "/.claude/skills/pptx-video-sync/pptx-video-sync"].find((f) => fs.existsSync(f));
  if (sync) require("child_process").execFileSync(sync, [OUT], { stdio: "inherit" });
  console.log("wrote", OUT);
})();
