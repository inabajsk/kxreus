// MuJoCo が衝突検知に使う形: eus2urdf.l / eus2mujoco.l で書き出した URDF・MJCF の当たり判定（部品ごとの凸包）を
// MuJoCo の画面で見る。12 機種の静止画と、方策で歩かせた記録の再生（見た目 | 当たり判定と接触点）
//   cd ~/kxreus/docs/kxr_mujoco_collision; tools/render_all.sh <gen-dir>; ./build.sh
//   NODE_PATH=<pptxgenjs のある node_modules> SKILL_DIR=<pptx スキル> node build_deck.js [out.pptx]
const pptxgen = require("pptxgenjs");
const fs = require("fs");
const path = require("path");
const { applyTheme } = require(process.env.SKILL_DIR + "/scripts/apply_theme.js");

const W = __dirname;
const OUT = process.argv[2] || path.join(W, "kxr_mujoco_collision.pptx");
const M = (f) => path.join(W, "media", f);
const has = (f) => fs.existsSync(M(f));

const THEME = {
  name: "kxr mujoco collision",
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
pres.title = "MuJoCo が衝突検知に使う形";
pres.author = "Masayuki Inaba";
pres.subject = "Collision shapes of the URDF/MJCF written by eus2urdf.l and eus2mujoco.l, shown as MuJoCo sees them, for 12 KXR robots, standing and walking";
const C = pres.SchemeColor;

// ---------- layouts ----------
const FOOT = "kxreus — MuJoCo が衝突検知に使う形（eus2urdf.l / eus2mujoco.l、12 機種）";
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
const R12 = [["kxrl4d", "kxrl4d-c（4 足・恐竜）"], ["kxrl4t", "kxrl4t-c（4 足・亀）"], ["kxrl6", "kxrl6-c（6 脚）"], ["kxrl2g", "kxrl2g-s3（2 足・腕）"],
  ["kxra6g", "kxra6g-s3（脚だけで歩く）"], ["kxrl2s", "kxrl2s"], ["kxrl2s-70x100", "kxrl2s-70x100"], ["kxrl2s-60x80", "kxrl2s-60x80"],
  ["kxrl2s-50x80", "kxrl2s-50x80"], ["kxrl2s-40x80", "kxrl2s-40x80"], ["kxrl2s-50x60", "kxrl2s-50x60"], ["kxrl2s-40x50", "kxrl2s-40x50"]];
const ST = {}, WK = {}, UW = {};
R12.forEach(([r]) => { ST[r] = J(`st_${r}.json`); WK[r] = J(`walk_${r}.json`); UW[r] = J(`uwalk_${r}.json`); });
const DIRS = "前・後・左・右・斜め・左旋回・右旋回・停止を 3 秒ずつ、計 24 秒";
const pc = (v) => (v === undefined || v === null ? "—" : Math.round(v * 100) + "%");
const f1 = (v) => (v === undefined || v === null ? "—" : v.toFixed(1));

// ======================================================================
{
  const s = pres.addSlide({ masterName: "TITLE_DARK" });
  s.addText("MuJoCo が衝突検知に使う形", { placeholder: "title" });
  s.addText("eus2urdf.l / eus2mujoco.l で EusLisp のモデルから URDF・MJCF を書き出し、MuJoCo に読み込んで、当たり判定の形（部品ごとの凸包）を MuJoCo の画面に出す\n12 機種の立ち姿勢と、全方向歩行の方策の記録の再生（MJCF・URDF それぞれ 見た目 ｜ 当たり判定と接触点）　2026-12-27", { placeholder: "body" });
}
{
  const s = content("流れ: EusLisp の部品から MuJoCo の当たり判定まで");
  const y = 1.25, h = 1.7, bw = 2.25, gap = 0.27;
  const items = [
    ["EusLisp のモデル", "rcb4robotconfig.l の記述から、サーボ・フレーム・基板などの body（csg で作った立体）を組み立てる", HEX.accent3],
    ["eus2urdf / eus2mujoco", "当たり判定は部品の body から（*collision-source* :body）。6 mm 未満の部品（ねじなど）は入れない", HEX.accent1],
    ["部品ごとの STL", "<link>_c<k>.stl をリンク座標で書く。見た目は細かいメッシュでリンクに 1 つ（<link>.stl）", HEX.accent2],
    ["URDF・MJCF", "URDF: <collision> を部品の数だけ\nMJCF: geom group 3（当たり）と group 2（見た目・接触なし）", HEX.accent4],
    ["MuJoCo", "メッシュの geom は、そのメッシュの凸包（qhull）で当たりを取る。凸でないくぼみは埋まる", HEX.accent5],
  ];
  items.forEach(([t, sub, col], i) => {
    const x = 0.5 + i * (bw + gap);
    box(s, x, y, bw, h, t, sub, col, { tfs: 11.5, sfs: 10.5 });
    if (i < items.length - 1) arrow(s, x + bw + 0.02, y + h / 2, x + bw + gap - 0.02, y + h / 2, "", HEX.accent6, { lw: 2 });
  });
  bullets(s, [
    "このスライドの絵はどれも MuJoCo で描いた。当たり判定は MuJoCo の凸包表示（mjVIS_CONVEXHULL）で、MuJoCo が実際に当たりに使う形そのもの",
    "当たる組は学習と同じ規則（robot_cfg.self_collision_plan）: 胴の子ごとの部位（腕・脚・頭）に分け、同じ部位の中どうしは当てない。床とは当てる。立ち姿勢で 0.5 mm より深く重なる体の組は外す",
    "URDF も MuJoCo はそのまま読める（<collision> が当たりの geom になる）。MJCF と同じ数の凸包になることを確かめた",
  ], 0.5, 3.2, 7.4, 3.7, 13);
  code(s, ";; URDF と MJCF を書き出す (kxr-train-model.l)\n(load \"kxr-train-model.l\")\n(kxr-train-model \"kxrl2g\" :from \"kxrl2g-s3\")\n;;  → urdfs/kxrl2g/urdf/kxrl2g.urdf, meshes/\n;;  → walking-kxr-rl/robot/mjcf/kxrl2g/kxrl2g.xml\n\n# MuJoCo の画面で見る\npython -m mujoco.viewer \\\n  --mjcf=walking-kxr-rl/robot/mjcf/kxrl2g/kxrl2g.xml\n#  左の Group enable: Geom の 3 を入れ 2 を外す\n#   （既定では group 0〜2 だけが見える）\n#  Rendering: Convex Hull を入れる\n\n;; irtviewer でも同じ形 (kxr-collision-view.l)\n(kxr-collision-view :part)", 8.15, 3.2, 4.7, 3.7, 10.5);
}
{
  const s = content("12 機種: 当たり判定の凸包の数と、歩行中の接触");
  const rows = [["機種", "リンク", "当たり判定の凸包\nMJCF ／ URDF", "メッシュの頂点\n（凸包の頂点）", "立ち姿勢で\n外す組", "床との接触 1 コマ平均\nMJCF ／ URDF", "自己衝突の\nあるコマ", "1 mm より深い\n食い込み"]];
  R12.forEach(([r, n]) => {
    const st = ST[r], wk = WK[r];
    rows.push([n, st ? String(st.bodies) : "—", st ? `${st.mjcf_collision} ／ ${st.urdf_collision}` : "—",
      st ? `${st.mesh_vert}（${st.hull_vert}）` : "—", wk ? String(wk.excluded_pairs) : "—",
      wk ? `${f1(wk.floor_contacts_mean)} ／ ${UW[r] ? f1(UW[r].floor_contacts_mean) : "—"}` : "—", wk ? pc(wk.self_contact_frames) : "—", wk ? pc(wk.self_pen_frames) : "—"]);
  });
  table(s, rows, 0.5, 1.2, 12.3, [2.45, 0.75, 1.65, 1.65, 1.1, 1.9, 1.3, 1.5], { fs: 10.5, rowH: 0.36 });
  txt(s, `凸包の頂点 = MuJoCo がメッシュから作った凸包の頂点の数（当たり判定はこちらで計算する）。歩行は各機種の今の全方向歩行の方策の記録（${DIRS}）を、新しい MJCF で運動学的に再生。自己衝突 = 学習で当てる組（別の部位どうし）の接触。URDF で再生しても同じ数になる（URDF の列）`,
    0.5, 6.25, 12.3, 0.7, { fontSize: 10.5, color: HEX.accent6 });
}
// 静止画: 2 機種ずつ
for (let p = 0; p < 6; p++) {
  const grp = R12.slice(p * 2, p * 2 + 2);
  const s = content(`立ち姿勢（${p + 1}/6）: MuJoCo の画面で見た当たり判定`);
  grp.forEach(([r, n], i) => {
    const y = 1.12 + i * 2.95;
    if (has(`st_${r}.png`)) fit(s, `st_${r}.png`, 0.45, y, 12.4, 2.9, { alt: `${n} の MuJoCo の当たり判定` });
    else txt(s, `(st_${r}.png なし)`, 0.5, y, 6, 0.4, { color: HEX.accent5 });
  });
}
// 歩行の動画: 2 機種ずつ横に並べる
for (let p = 0; p < 6; p++) {
  const grp = R12.slice(p * 2, p * 2 + 2);
  const s = content(`MJCF で全方向歩行（${p + 1}/6）: 見た目 ｜ 当たり判定と接触点`);
  grp.forEach(([r, n], i) => {
    const x = 0.4 + i * 6.3;
    vid(s, `walk_${r}`, x, 1.2, 6.2, 3.4, "");
    const wk = WK[r], st = ST[r];
    txt(s, n, x, 4.55, 6.2, 0.4, { fontSize: 15, bold: true });
    bullets(s, wk ? [
      `当たり判定の凸包 ${wk.ncoll}（立ち姿勢で外す組 ${wk.excluded_pairs}）`,
      `床との接触 1 コマ平均 ${f1(wk.floor_contacts_mean)} 点`,
      `自己衝突のあるコマ ${pc(wk.self_contact_frames)}、1 mm より深い食い込み ${pc(wk.self_pen_frames)}`,
    ] : ["（データなし）"], x, 4.95, 6.2, 1.6, 12);
  });
  txt(s, `全方向歩行の方策の記録（${DIRS}）を再生。右の画面: MuJoCo の凸包表示で描いた当たり判定（少し透かしている）。赤い球 = 床との接触点、黄色い球 = 自己衝突の接触点`, 0.5, 6.6, 12.3, 0.4, { fontSize: 11, color: HEX.accent6 });
}
// URDF で全方向歩行: 2 機種ずつ横に並べる
for (let p = 0; p < 6; p++) {
  const grp = R12.slice(p * 2, p * 2 + 2);
  const s = content(`URDF で全方向歩行（${p + 1}/6）: visual ｜ collision と接触点`);
  grp.forEach(([r, n], i) => {
    const x = 0.4 + i * 6.3;
    vid(s, `uwalk_${r}`, x, 1.2, 6.2, 3.4, "");
    const uw = UW[r], wk = WK[r];
    txt(s, n + "（URDF）", x, 4.55, 6.2, 0.4, { fontSize: 15, bold: true });
    bullets(s, uw ? [
      `collision の凸包 ${uw.ncoll}（MJCF ${wk ? wk.ncoll : "—"}）、立ち姿勢で外す組 ${uw.excluded_pairs}`,
      `床との接触 1 コマ平均 ${f1(uw.floor_contacts_mean)} 点（MJCF ${wk ? f1(wk.floor_contacts_mean) : "—"} 点）`,
      `自己衝突のあるコマ ${pc(uw.self_contact_frames)}、1 mm より深い食い込み ${pc(uw.self_pen_frames)}`,
    ] : ["（データなし）"], x, 4.95, 6.2, 1.6, 12);
  });
  txt(s, `eus2urdf.l の URDF を MuJoCo でそのまま読み、胴に自由関節を足して同じ記録（${DIRS}）を再生。左 = <visual>、右 = <collision>（MuJoCo の凸包）。赤い球 = 床との接触点、黄色い球 = 自己衝突`, 0.5, 6.6, 12.3, 0.4, { fontSize: 11, color: HEX.accent6 });
}
{
  const s = content("まとめ");
  const NOTE = J("notes.json") || {};
  bullets(s, NOTE.summary || [
    "eus2urdf.l / eus2mujoco.l は、当たり判定を EusLisp の部品（body）ごとのメッシュで書き出す。MuJoCo はそれぞれを凸包にして当たりを取るので、サーボと金具のすき間は埋まらない",
    "URDF をそのまま MuJoCo で読んでも、MJCF と同じ数の凸包になり、全方向歩行の再生でも床との接触・自己衝突が MJCF と同じになる",
    "全方向歩行の方策の記録を再生すると、床との接触は足の裏の凸包で取れていて、12 機種とも自己衝突の食い込みはない",
    "irtviewer でも (kxr-collision-view :part) で同じ形を見られる（凸包は kxr-collision-view.l の quickhull-3d。qhull と体積が一致）",
  ], 0.6, 1.3, 12.1, 5.6, 15);
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  const sync = [process.env.HOME + "/.local/bin/pptx-video-sync", process.env.HOME + "/.claude/skills/pptx-video-sync/pptx-video-sync"].find((f) => fs.existsSync(f));
  if (sync) require("child_process").execFileSync(sync, [OUT], { stdio: "inherit" });
  console.log("wrote", OUT);
})();
