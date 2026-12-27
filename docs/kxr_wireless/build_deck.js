// KXR ロボットをスマホ・PC から無線で動かす: 構成・プログラム・インストール・シミュレーション動画
//   cd ~/kxreus/docs/kxr_wireless
//   NODE_PATH=<pptxgenjs のある node_modules> SKILL_DIR=<pptx スキル> node build_deck.js [out.pptx]
const pptxgen = require("pptxgenjs");
const fs = require("fs");
const path = require("path");
const { applyTheme } = require(process.env.SKILL_DIR + "/scripts/apply_theme.js");

const W = __dirname;
const OUT = process.argv[2] || path.join(W, "kxr_wireless_control.pptx");
const M = (f) => path.join(W, "media", f);
const has = (f) => fs.existsSync(M(f));

const THEME = {
  name: "KXR Wireless",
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
// スライドに書くロボット名は、背中に M5 を載せたモデルの名前にする（2026-12-27）。
// ファイル名・コマンド（kxrl4t_irt.mp4, echo-kxrl4t.l, dist/kxrl4t/...）はそのまま。
const RENAME = { kxrl4t: "kxrl4t-c", kxrl4d: "kxrl4d-c", kxrl6: "kxrl6-c", kxrl2g: "kxrl2g-s3", kxra6g: "kxra6g-s3" };
const RENAME_RE = /(?<![\w.-])(?<!(?<!kxrl4t|kxrl4d|kxrl6|kxrl2g|kxra6g)\/)(kxrl4t|kxrl4d|kxrl6|kxrl2g|kxra6g)(?![\w.-]|\/[\w.-]*[\/.])/g;
const rn = (t) => (typeof t === "string" ? t.replace(RENAME_RE, (m) => RENAME[m]) : t);
const rnText = (t) => (Array.isArray(t) ? t.map((r) => (r && typeof r === "object" ? { ...r, text: rn(r.text) } : rn(r))) : rn(t));
{
  const addSlide0 = pres.addSlide.bind(pres);
  pres.addSlide = (...a) => {
    const sl = addSlide0(...a);
    const at = sl.addText.bind(sl), tb = sl.addTable.bind(sl), nt = sl.addNotes.bind(sl);
    sl.addText = (t, o) => at(rnText(t), o);
    sl.addTable = (rows, o) => tb(rows.map((row) => row.map((c) => (c && typeof c === "object" ? { ...c, text: rnText(c.text) } : rn(c)))), o);
    sl.addNotes = (t) => nt(rn(t));
    return sl;
  };
}
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
pres.title = "KXR ロボットをスマホ・PC から無線で動かす";
pres.author = "Masayuki Inaba";
pres.subject = "KXR + RCB-4 + M5Stack(ESP32) wireless control: phone page, PC EusLisp, firmware install, MuJoCo / irtviewer simulation";
const C = pres.SchemeColor;

// ---------- layouts ----------
const FOOT = "kxreus — KXR ロボットの無線操縦（スマホ・PC）";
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

// ======================================================================
// 1. 表紙
// ======================================================================
section("はじめに");
{
  const s = pres.addSlide({ masterName: "TITLE_DARK", sectionTitle: curSection });
  s.addText("KXR ロボットを\nスマホ・PC から無線で動かす", { placeholder: "title" });
  s.addText("ロボットに載せる M5（ESP32）・スマホのブラウザ画面・PC の EusLisp ／ どこの何をどう書き込むか ／ " +
    "5 機種の動きを MuJoCo と irtviewer で事前に確かめる", { placeholder: "body" });
  const rs = ["kxrl2g", "kxrl4t", "kxrl4d", "kxrl6", "kxra6g"];
  rs.forEach((r, i) => {
    s.addShape(pres.shapes.OVAL, { x: 0.8 + i * 1.5, y: 5.75, w: 1.25, h: 1.25, fill: { color: "FFFFFF" }, line: { color: "FFFFFF" }, objectName: nm("cover-bg") });
    fit(s, `model_${r}.png`, 0.88 + i * 1.5, 5.83, 1.09, 1.09);
  });
  s.addText("2026-12-24 ・ ~/kxreus（atom_phone / m5stack / atom / walking-kxr-rl / eusview）", { x: 8.6, y: 6.6, w: 4.3, h: 0.4, fontSize: 11, color: "8FA3BF", align: "right", margin: 0, isTextBox: true, objectName: nm("cover-date") });
}

// 2. 結論
{
  const s = content("結論: まず使うのはこの 2 つ");
  card(s, 0.55, 1.25, 6.0, 5.55, "EAF3FB");
  card(s, 6.8, 1.25, 6.0, 5.55, "F2ECFA");
  pill(s, "スマホ", 0.85, 1.45, 1.2, HEX.accent2);
  txt(s, "ロボットの M5 が出す Web ページをブラウザで開くだけ", 2.2, 1.43, 4.2, 0.4, { fontSize: 15, bold: true });
  bullets(s, [
    { t: "ファームウェア: m5stack/*_m5stickv_kxrms（最新。1 つで 5 機種）", b: true },
    "ロボット側: M5StickC（kxrl4t / kxrl4d / kxrl6 / kxra6g）または AtomS3（kxrl2g）を RCB-4 の COM 端子へ",
    "スマホ側: インストール不要。LCD の QR → Wi-Fi 設定 → 操縦ページ",
    "できること: スティックで歩行（M5 の中で RL 方策を 30 Hz 実行）、モーション呼び出し、起立・着座、音声、方策の入れ替え、機種選択、M5StickV の検出設定",
  ], 0.85, 2.0, 3.75, 4.7, 14);
  fit(s, "kxrms_main.png", 4.75, 1.95, 1.65, 4.75);
  pill(s, "PC", 7.1, 1.45, 1.2, HEX.accent4);
  txt(s, "EusLisp の rcb4interface をそのまま無線で使う", 8.45, 1.43, 4.2, 0.4, { fontSize: 15, bold: true });
  bullets(s, [
    { t: "PC 側 ATOM Echo ⇔ ESP-NOW ⇔ ロボットの M5（atom/echo_m5stickc_kxr5s）", b: true },
    "M5 は RCB-4 のバイト列を素通しするので、USB 接続と同じプログラム（角度指令・モーション再生・IK・実機角度の表示）が動く",
    "IMU（0x90）と M5StickV（0x91）の問い合わせは M5 がその場で答える",
    "Wi-Fi なら policy_teleop.py（UDP 9000、キーボード操縦）や s3_wifi_captiv（TCP 4000）も使える",
  ], 7.1, 2.0, 5.5, 3.3, 14);
  code(s, "$ irteusgl atom/echo_m5stickc_kxr5s/echo-kxrl4t.l\n1.irteusgl$ (echo-init)\n2.irteusgl$ (send *ri* :timer-on)", 7.1, 5.3, 5.5, 1.2, 12);
}

// 3. 全体マップ
{
  const s = content("どこに何があるか: 無線操縦に関わるディレクトリ");
  table(s, [
    ["ディレクトリ", "世代・状態", "ロボットに載せる M5", "無線", "相手"],
    ["m5stack/*_m5stickv_kxrms", "第2世代・最新", "AtomS3 または M5StickC（+M5StickV/UnitV）", "Wi-Fi(HTTP/HTTPS)・ESP-NOW・BLE", "スマホ / PC"],
    ["m5stack/*_m5stickv_kxr5s", "第2世代", "同上（機種選択ページなし）", "Wi-Fi・ESP-NOW", "スマホ / PC"],
    ["m5stack/atoms3_m5stickv_kxrl2s", "kxrl2s シリーズ専用", "AtomS3（+M5StickV）・PC 側ブリッジ同梱", "Wi-Fi・ESP-NOW（自動ペアリング）", "スマホ / PC（方策実行）"],
    ["atom_phone/atom_rcb4_bridge_<robot>", "第1世代・機種ごと", "AtomS3", "Wi-Fi（HTTP 80・UDP 9000）", "スマホ / PC"],
    ["atom_m5stickv_phone/", "第1世代＋カメラ", "AtomS3 + M5StickV", "Wi-Fi", "スマホ / PC"],
    ["atom/echo_m5stickc_kxr5s", "PC 用ブリッジ", "M5StickC（PC 側 ATOM Echo）", "ESP-NOW ch1", "PC（EusLisp）"],
    ["atom/s3_echo_with_I2C ほか", "PC 用ブリッジ", "AtomS3 / ATOM Echo", "ESP-NOW（音声コマンド付き）", "PC"],
    ["atom/s3_wifi_captiv", "PC 用", "AtomS3 単体", "Wi-Fi TCP 4000", "PC（socat）"],
    ["m5stack/atoms3_kxra6g", "kxra6g 専用", "AtomS3", "ESP-NOW（Web なし）", "PC"],
    ["walking-kxr-rl/", "学習", "—", "—", "M5 に載せる方策を作る"],
  ], 0.55, 1.25, 12.2, [3.35, 1.75, 3.15, 2.45, 1.5], { fs: 11.5 });
  txt(s, "atom_phone と atom_m5stickv_phone は動くが、第2世代（kxr5s / kxrms）に引き継がれた。旧 m5stack/m5stickc_m5unitv_kxrl4d などの機種別フォルダは削除済み（5afd915）。",
    0.55, 6.35, 12.2, 0.6, { fontSize: 12, color: HEX.accent6 });
}

// ======================================================================
sectionSlide("ロボットと M5 ボード", "5 機種（kxr5s）・M5 の役割・配線", "01");

// 5 機種
{
  const s = content("対象のロボット 5 機種（kxr5s）");
  const R = [
    ["kxrl2g", "2 足（脚 5 軸）\n腕にグリッパ", "歩行方策 / モーション56", "AtomS3"],
    ["kxrl4t", "4 足・亀型\n股 2 軸のみ", "歩行方策 / モーション17", "M5StickC"],
    ["kxrl4d", "4 足・恐竜型\n脚 4 軸＋首グリッパ", "歩行・起き上がり方策 / モーション30", "M5StickC"],
    ["kxrl6", "6 脚\n脚 3 軸", "歩行方策 / モーション24", "M5StickC"],
    ["kxra6g", "腕付け替え型\n6 軸腕＋グリッパ", "モーション表（脚の種類を自動判別）", "M5StickC / AtomS3"],
  ];
  R.forEach((r, i) => {
    const x = 0.55 + i * 2.47;
    card(s, x, 1.25, 2.3, 5.6, "F4F6F9");
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: x + 0.1, y: 1.35, w: 2.1, h: 2.1, rectRadius: 0.08, fill: { color: "FFFFFF" }, line: { color: "FFFFFF" }, objectName: nm("imgbg") });
    fit(s, `model_${r[0]}.png`, x + 0.12, 1.37, 2.06, 2.06);
    txt(s, r[0], x + 0.1, 3.55, 2.1, 0.4, { fontSize: 18, bold: true, align: "center", color: HEX.accent3 });
    txt(s, r[1], x + 0.1, 3.98, 2.1, 0.75, { fontSize: 13, align: "center" });
    txt(s, "M5 の中で動かすもの", x + 0.1, 4.8, 2.1, 0.3, { fontSize: 10.5, align: "center", color: HEX.accent6 });
    txt(s, r[2], x + 0.1, 5.08, 2.1, 0.7, { fontSize: 12, align: "center", bold: true });
    pill(s, r[3], x + 0.25, 6.05, 1.8, HEX.accent1, { fs: 11 });
  });
}

// M5 ボードの役割
{
  const s = content("M5 シリーズ（ESP32）の役割");
  const B = [
    ["AtomS3", HEX.accent1, "ESP32-S3・LCD・IMU", ["RCB-4 の COM アダプタ（USB Dual Adapter の代わり）", "Wi-Fi で操縦ページを出す・方策を実行", "UART: G2→RCB-4 Rx, G1←Tx（第1世代）/ G6・G5（kxrms、Grove は I2C 用）", "kxrl2g は逆さ付け（DISPLAY_ROTATION=2）"]],
    ["M5StickC", HEX.accent1, "ESP32-PICO・LCD・IMU", ["kxrl4t / kxrl4d / kxrl6 / kxra6g の標準", "HAT 端子 G26(TX)/G36(RX) で RCB-4", "Grove（G33/G32）は内蔵 IMU と別の I2C → M5StickV が IMU を乱さない", "4 MB flash: huge_app.csv"]],
    ["M5StickV / UnitV", HEX.accent3, "K210・カメラ（MaixPy）", ["I2C スレーブ 0x24（左目）/ 0x25（右目）", "AprilTag・物体・顔・キューブ面の検出", "見つけたら SD の音声で喋る", "RCB-4 拡張命令 0x91 で PC からも読める"]],
    ["ATOM Echo", HEX.accent4, "ESP32・マイク・スピーカ", ["PC 側の無線ドングル（USB 500000 bps）", "ロボットの M5 と ESP-NOW 1 対 1", "ボタンで 1 秒録音 → ロボット側で音声認識（Edge Impulse 6 語）", "PC 不要の音声モーション呼び出し"]],
  ];
  B.forEach((b, i) => {
    const x = 0.55 + i * 3.1;
    card(s, x, 1.25, 2.95, 5.6, "F4F6F9");
    s.addShape(pres.shapes.OVAL, { x: x + 0.2, y: 1.45, w: 0.55, h: 0.55, fill: { color: b[1] }, line: { color: b[1] }, objectName: nm("dot") });
    txt(s, String(i + 1), x + 0.2, 1.45, 0.55, 0.55, { fontSize: 18, bold: true, color: "FFFFFF", align: "center", valign: "middle" });
    txt(s, b[0], x + 0.9, 1.4, 2.0, 0.42, { fontSize: b[0].length > 10 ? 15 : 18, bold: true, color: b[1], valign: "middle" });
    txt(s, b[2], x + 0.9, 1.84, 2.0, 0.3, { fontSize: 11, color: HEX.accent6 });
    bullets(s, b[3], x + 0.2, 2.35, 2.6, 4.4, 13);
  });
}

// 配線
{
  const s = content("ロボット側の配線: RCB-4 ⇔ M5 ⇔ M5StickV");
  box(s, 0.7, 2.3, 2.6, 1.6, "RCB-4", "COM 端子（GND-Rx-Tx）\n1.25 Mbps 8E1・反転\nサーボ 10〜22 個（ICS）", HEX.accent3);
  box(s, 4.6, 1.9, 3.3, 2.4, "M5StickC / AtomS3", "UART: G26/G36（StickC）\nG6/G5（AtomS3 kxrms）\nG2/G1（AtomS3 第1世代）\n内蔵 IMU（MPU6886）", HEX.accent1);
  box(s, 9.3, 1.9, 3.3, 1.1, "M5StickV 左 0x24", "I2C スレーブ（K210）", HEX.accent3, { sfs: 11 });
  box(s, 9.3, 3.2, 3.3, 1.1, "M5StickV 右 0x25", "または M5 UnitV", HEX.accent3, { sfs: 11 });
  arrow(s, 3.3, 3.1, 4.6, 3.1, "UART", HEX.accent3, { both: true, labw: 1.2 });
  arrow(s, 7.9, 2.45, 9.3, 2.45, "I2C 100 kHz", HEX.accent3, { both: true, labw: 1.4 });
  arrow(s, 7.9, 3.75, 9.3, 3.75, "Grove G33/G32", HEX.accent3, { both: true, labw: 1.6 });
  bullets(s, [
    { t: "RCB-4 の信号（0/5 V）を 3.3 V の GPIO にそのままつないでいる（README の注意どおり、電源 5 V はつながない・GND は共通）", fs: 13 },
    { t: "M5 は RCB-4 のフレームを中継しつつ、拡張命令 0x90（IMU 15 バイト）と 0x91（M5StickV の I2C）だけは自分で答える。どのモードでも答えるので、歩行中でも姿勢を聞ける", fs: 13 },
    { t: "M5StickC で TwoWire(1) を自作すると内蔵 IMU と同じ I2C 周辺回路を取り合って固まる → M5.Ex_I2C を使う（rcb4_link.cpp の先頭コメント）", fs: 13 },
    { t: "M5Stack FIRE / GRAY は Port A が内蔵 IMU と同じバスなので M5StickV を付けると IMU 値が狂う（実機で確認）→ M5StickC を採用", fs: 13 },
  ], 0.7, 4.75, 12.0, 2.2, 13);
}

// ロボット×ボード表
{
  const s = content("機種ごとの組み合わせと書き込むファームウェア");
  table(s, [
    ["ロボット", "ロボット側 M5", "ファームウェア（PlatformIO）", "スマホでできること", "PC でできること"],
    ["kxrl2g", "AtomS3（+M5StickV）", "m5stack/atoms3_m5stickv_kxrms/atoms3\n（env m5stack-atoms3）", "スティック歩行・モーション・起立/着座", "EusLisp（USB / ESP-NOW）\npolicy_teleop.py"],
    ["kxrl4t", "M5StickC（+M5StickV）", "m5stack/m5stickc_m5stickv_kxrms/m5stickc\n（env m5stickc）", "スティック歩行・モーション", "echo-kxrl4t.l（ESP-NOW・実機角度と IMU 表示）"],
    ["kxrl4d", "M5StickC（+M5StickV）", "同上", "歩行・起き上がり方策・モーション", "EusLisp・policy_teleop.py"],
    ["kxrl6", "M5StickC（+M5StickV）", "同上", "スティック歩行・モーション", "EusLisp・policy_teleop.py"],
    ["kxra6g", "M5StickC / AtomS3", "同上 / m5stack/atoms3_kxra6g（ブリッジ専用）", "モーション表（POLICY モードで脚の種類に応じて呼ぶ）", "EusLisp（ESP-NOW）"],
    ["（M5StickV）", "K210", "m5stack/*/m5stickv（MaixPy・boot.py）", "検出のオン・オフ、喋る設定（/m5v）", ":m5stickv-* で検出結果"],
  ], 0.55, 1.25, 12.2, [1.3, 2.1, 3.9, 2.6, 2.3], { fs: 11.5 });
  txt(s, "どの M5 に何の機種として動くかは書き込み後に決める: ボタンだけの ROBOT モード、シリアルの robot <name>、kxrms ではスマホの「候補ロボット」ページ（つながっているサーボ ID から候補を並べる）。設定は NVS に保存。",
    0.55, 6.2, 12.2, 0.7, { fontSize: 12.5, color: HEX.dk2 });
}

// ======================================================================
sectionSlide("スマホから操縦する", "構成・はじめての接続・操縦画面・スティックで何が起きるか", "02");

// 構成図
{
  const s = content("システム構成: スマホ ⇔ ロボット");
  box(s, 0.55, 1.6, 2.6, 2.6, "スマホ", "Safari / Chrome\nインストール不要\nPWA としてホームに置ける", HEX.accent2);
  box(s, 4.1, 1.35, 2.5, 1.25, "Wi-Fi AP（研究室）", "STA で参加", HEX.accent6, { sfs: 11 });
  box(s, 4.1, 3.0, 2.5, 1.25, "AP なしの場所", "M5 が自分で AP\n（STANDALONE_AP）", HEX.accent6, { sfs: 11 });
  box(s, 7.5, 1.35, 2.85, 3.0, "M5（AtomS3 / StickC）", "HTTP 80・HTTPS 443\n/c?f=…（10 Hz）\n方策 MLP 30 Hz\n（推論 3 ms・1 周 25 ms）\nmDNS <robot>.local", HEX.accent1);
  box(s, 11.0, 1.35, 1.8, 1.4, "RCB-4", "サーボ\n読み書き", HEX.accent3, { sfs: 11 });
  box(s, 11.0, 3.0, 1.8, 1.35, "M5StickV", "I2C\n検出結果", HEX.accent3, { sfs: 11 });
  arrow(s, 3.15, 2.2, 4.1, 2.0, "", HEX.accent2, { both: true });
  arrow(s, 3.15, 3.4, 4.1, 3.6, "", HEX.accent2, { both: true });
  arrow(s, 6.6, 2.0, 7.5, 2.0, "", HEX.accent2, { both: true });
  arrow(s, 6.6, 3.6, 7.5, 3.6, "", HEX.accent2, { both: true });
  arrow(s, 10.35, 2.05, 11.0, 2.05, "", HEX.accent3, { both: true });
  arrow(s, 10.35, 3.65, 11.0, 3.65, "", HEX.accent3, { both: true });
  card(s, 0.55, 4.75, 12.25, 2.1, "F4F6F9");
  bullets(s, [
    { t: "スマホが送るのは 9 バイトの指令（vx・vy・wz・モード）だけ。関節角の計算（RL 方策）・サーボの読み書き・転倒判定は全部ロボットの M5 の中", b: true },
    "M5 が返すのは 34 バイトのテレメトリ（状態・指令・ループ時間・重力方向・M5StickV）。ページはそれを 10 Hz で表示",
    "安全: 0.5 秒指令が来なければ指令 0、3 秒で全サーボ脱力、サーボ読み出し 2 回失敗で FAULT。画面右上の HOLD はいつでも押せる",
    "Wi-Fi・Web・LCD は core 0、制御ループは core 1（Wi-Fi で制御周期が乱れない）",
  ], 0.8, 4.9, 11.8, 1.9, 13);
}

// 初回接続
{
  const s = content("はじめての接続: QR → Wi-Fi 設定 → 操縦ページ");
  const steps = [
    ["1", "電源を入れる", "Wi-Fi 未設定なら M5 が\n<robot>-wifi という AP を出す\n（パスワードなし）"],
    ["2", "スマホで AP に入る", "キャプティブポータルで\n設定ページが自動で開く"],
    ["3", "SSID を選ぶ", "近くの AP 一覧から選んで\nパスワード → Save and connect\nAP がなければ「use this AP」"],
    ["4", "LCD の QR を読む", "STATUS 画面の QR が\nhttp://<ロボットの IP>\n→ 操縦ページが開く"],
  ];
  steps.forEach((st, i) => {
    const y = 1.3 + i * 1.38;
    s.addShape(pres.shapes.OVAL, { x: 0.6, y, w: 0.62, h: 0.62, fill: { color: HEX.accent2 }, line: { color: HEX.accent2 }, objectName: nm("step") });
    txt(s, st[0], 0.6, y, 0.62, 0.62, { fontSize: 20, bold: true, color: "FFFFFF", align: "center", valign: "middle" });
    txt(s, st[1], 1.4, y - 0.02, 3.6, 0.38, { fontSize: 16, bold: true });
    txt(s, st[2], 1.4, y + 0.36, 3.9, 0.95, { fontSize: 12, color: HEX.dk2 });
  });
  fit(s, "kxrms_provision.png", 5.55, 1.25, 3.3, 5.6);
  txt(s, "設定ページ（kProvisionPage）", 5.55, 6.6, 3.3, 0.3, { fontSize: 10.5, color: HEX.accent6, align: "center" });
  card(s, 9.15, 1.25, 3.65, 5.6, "F4F6F9");
  txt(s, "USB で先に設定する場合", 9.35, 1.4, 3.3, 0.35, { fontSize: 14, bold: true });
  code(s, "$ cd atom_phone/atom_common/tools\n$ ./wifi_setup.py --ssid LAB \\\n   --password **** /dev/ttyACM0\n$ ./wifi_setup.py --show /dev/ttyACM0", 9.35, 1.85, 3.3, 1.45, 10.5);
  bullets(s, [
    "シリアル 115200 で net?（状態）・net!（消去）・net scan",
    "認証情報は NVS に保存（リポジトリにもビルドフラグにも入れない）",
    "ボタン 3 回クリックで設定し直し",
    "ボタン長押しで BRIDGE → STATUS → POLICY。操縦は POLICY モード",
  ], 9.35, 3.5, 3.3, 3.3, 12.5);
}

// 操縦画面
{
  const s = content("操縦ページ（ファームウェアに入っている HTML そのもの）");
  fit(s, "kxrms_main.png", 0.55, 1.2, 2.85, 5.75);
  const L = [
    ["スティック", "上下 = 前後の速さ、左右 = 旋回。全方向方策（omni-*）を実行中は後退もでき、「左右: 横移動」ボタンで左右を横移動に切り替え。離すと中央に戻る。触ると run になる。M5 側で学習した範囲に制限", HEX.accent2],
    ["HOLD", "赤い丸。いつでも押せる非常停止（方策は動いたまま初期姿勢へ）", HEX.accent5],
    ["run / hold / free / rise / sit", "方策を動かす・止める・脱力・起立・着座", HEX.accent3],
    ["姿勢表示", "重力ベクトルから roll / pitch（attitude: IMU で実センサ）", HEX.accent6],
    ["call motion", "RCB-4 に入っているモーション（Heart to Heart の名前）を番号で呼ぶ", HEX.accent1],
    ["🎤 話す・実行", "「5番」「ぜんしん」などで呼ぶ（音声認識は HTTPS のとき）", HEX.accent4],
    ["候補を見る →", "機種の確認・変更ページ（kxrms）", HEX.accent3],
    ["actor・upload・load・fetch", "方策の切り替え、.bin の書き込み、保存済みの読み込み、GitHub から最新を取得", HEX.accent2],
    ["log", "テレメトリをスマホに貯め、PC の log_server.py（8787）へ送る", HEX.accent6],
  ];
  L.forEach((l, i) => {
    const y = 1.22 + i * 0.63;
    s.addShape(pres.shapes.OVAL, { x: 3.7, y: y + 0.08, w: 0.22, h: 0.22, fill: { color: l[2] }, line: { color: l[2] }, objectName: nm("dot") });
    txt(s, l[0], 4.05, y, 2.7, 0.55, { fontSize: 13.5, bold: true, valign: "top" });
    txt(s, l[1], 6.75, y, 3.55, 0.6, { fontSize: 11.5, color: HEX.dk2 });
  });
  fit(s, "kxrms_stick.png", 10.5, 1.2, 2.3, 2.5);
  txt(s, "スティックを右上へ（vx>0・左旋回）", 10.45, 3.7, 2.4, 0.5, { fontSize: 10.5, color: HEX.accent6, align: "center" });
  fit(s, "gen1_kxrl4t.png", 10.6, 4.3, 2.1, 2.35);
  txt(s, "第1世代（atom_phone）の同じページ", 10.45, 6.65, 2.4, 0.3, { fontSize: 10.5, color: HEX.accent6, align: "center" });
}

// スティックで何が起きる
{
  const s = content("スティックを倒すと何が起きるか: M5 の中の RL 方策が歩かせる");
  vid(s, has("kxrl4d_omni_free.mp4") ? "kxrl4d_omni_free" : "kxrl4d_omni_v2", 0.55, 1.2, 6.3, 5.0, "kxrl4d-c: 前・後・左・右・斜め・左旋回・右旋回・停止（MuJoCo・自己衝突あり, omni-bp1）");
  card(s, 7.1, 1.2, 5.7, 5.65, "F4F6F9");
  txt(s, "M5 の 30 Hz ループ（lib/policy_mode）", 7.35, 1.35, 5.3, 0.4, { fontSize: 16, bold: true });
  const st = [
    ["サーボ角を読む", "RCB-4 から全サーボ（kxrl4d 19 個）20 ms"],
    ["観測を作る", "関節角・角速度・重力方向（IMU）・指令 vx, vy, wz・歩行位相"],
    ["MLP 推論", "重みは SRAM（3.0 ms。flash からだと 9.8 ms）"],
    ["目標角を書く", "関節範囲で制限して RCB-4 へ。1 周 24.8 ms"],
  ];
  st.forEach((t, i) => {
    const y = 1.95 + i * 0.95;
    pill(s, String(i + 1), 7.35, y + 0.05, 0.42, HEX.accent1, { h: 0.42, fs: 14 });
    txt(s, t[0], 7.95, y, 4.7, 0.38, { fontSize: 14, bold: true });
    txt(s, t[1], 7.95, y + 0.38, 4.7, 0.5, { fontSize: 12, color: HEX.dk2 });
  });
  txt(s, "方策は walking-kxr-rl（mjlab + rsl_rl PPO）で学習し、tools/export_policy.py で C ヘッダに、または .bin にしてスマホから書き込む。左の動画は同じ方策を MuJoCo で動かしたもの = 実機で期待する動き。",
    7.35, 5.8, 5.3, 1.0, { fontSize: 12, color: HEX.accent6 });
}

// 全機種 omni
if (["kxrl2g", "kxrl4t", "kxrl6"].some((r) => has(r + "_omni.mp4"))) {
  const s = content("同じスティック指令で各機種が歩く（MuJoCo・全方向方策）");
  const R = [[has("kxrl2g_omni_free.mp4") ? "kxrl2g_omni_free" : "kxrl2g_omni_ft", "kxrl2g-s3（omni-bp1・主に前後）"], [has("kxrl4t_omni_v1.mp4") ? "kxrl4t_omni_v1" : "kxrl4t_omni", "kxrl4t-c（omni-bp1）"], [has("kxrl6_omni_v1.mp4") ? "kxrl6_omni_v1" : "kxrl6_omni", "kxrl6-c（omni-bp1）"], ["kxra6g_omni", "kxra6g-s3（脚だけ leg-v1）"], ["kxrl2s_omni", "kxrl2s（新しく学習）"]];
  R.forEach((r, i) => vid(s, r[0], 0.55 + i * 2.47, 1.3, 2.38, 3.6, r[1]));
  bullets(s, [
    "指令の順番は omni_eval.py と同じ: 前 → 後 → 左 → 右 → 斜め → 左旋回 → 右旋回 → 停止（各 3 秒）。画面上の文字が今の指令",
    "スマホのスティック: 上下 = vx（前後）、左右 = wz（旋回）。全方向方策を実行中は「左右: 横移動」ボタンで左右が vy（横移動）になる。M5 は omni-* の方策だけ前後・横 ±0.3 m/s（機種の上限まで）・旋回 ±0.3 rad/s を通す",
    "実測（自己衝突ありの MuJoCo、各指令 3 秒の後半 2 秒・16 台の平均）。M5 を載せた新しいモデルで追加学習した omni-bp1: kxrl4d-c 前 0.20 / 横 0.18〜0.19 m/s・旋回 0.22〜0.23 rad/s、kxrl6-c 前 0.14 / 横 0.17〜0.21・旋回 0.18、kxrl4t-c 前 0.12 / 横 0.07〜0.08・旋回 0.08〜0.11。kxra6g-s3 は脚だけの leg-v1 で前 0.13 / 横 0.12〜0.13・旋回 0.08〜0.11、kxrl2s 前 0.19 / 横 0.22・旋回 0.21〜0.23（MuJoCo のみ）。転倒は kxra6g-s3 の 6% 以外 0",
    { t: "kxrl2g-s3（AtomS3 + 頭の M5StickV）: 前の omni-v4 は新しいモデルで 100% 転ぶ。追加学習 3 回（計 4500 回）の omni-bp1 は 前 0.18・後 0.21 m/s で転倒なし、ただし横 0.04〜0.08 m/s・旋回 0.02〜0.05 rad/s と弱い。当たり判定を部品ごとにしたモデルで追加学習中（docs/kxr_collision）", c: HEX.accent5 },
  ], 0.7, 3.55, 12.0, 3.2, 13);
}

// 自己衝突: kxrl2g の脚のめり込み
if (has("kxrl2g_front_cmp.mp4")) {
  const s = content("脚どうしがぶつからない歩き方に学習し直した（kxrl2g の横歩き）");
  vid(s, "kxrl2g_front_cmp", 0.55, 1.2, 7.6, 4.2, "左: omni-v3（自己衝突なしで学習・再生）  右: omni-v4（自己衝突ありで学習・再生）  正面から・左 → 右の横歩き");
  table(s, [
    ["kxrl2g（指令 0.24 m/s・0.24 rad/s）", "omni-v3", "omni-v4"],
    ["前 / 後 (m/s)", "0.02 / −0.03 *", "0.19 / −0.18"],
    ["左 / 右 (m/s)", "0.05 / −0.04 *", "0.13 / −0.13"],
    ["左旋回 / 右旋回 (rad/s)", "0.02 / −0.04 *", "0.17 / −0.14"],
    ["脚・腕どうしの接触", "52% のステップ", "0%"],
    ["横歩き中の足平どうしの接触", "28〜42%", "0%"],
    ["転倒", "38% *", "0%"],
  ], 8.35, 1.2, 4.45, [2.05, 1.2, 1.2], { fs: 10.5 });
  txt(s, "* 自己衝突ありで再生したとき。自己衝突なしなら omni-v3 も 前 0.20・横 0.18 m/s で歩くが、膝と足首が最大 3 cm めり込んでいる", 8.35, 4.15, 4.45, 0.7, { fontSize: 10, color: HEX.accent6 });
  bullets(s, [
    "原因: walking-kxr-rl の MuJoCo モデルは部品どうしの衝突を切っていた（URDF→MJCF 変換の初期設定のまま）。方策は脚を重ねて横に歩くのが楽だと覚えた。実機では脚がぶつかる",
    "直したこと: 違う脚・腕・胴体どうしは常に衝突させ（robot_cfg.py）、触れたら減点（0.05 N 超）、2 足は足平の横の間隔が立ち姿勢より 3 mm 以上狭くなったら減点（env_cfgs.py）",
    "4 機種とも自己衝突ありで測り直した: kxrl4t・kxrl6 はもともと接触 0、kxrl4d は 9% 触れていたので追加学習（omni-v3）、kxrl2g は omni-v4。このスライド以降の MuJoCo 動画はすべて自己衝突あり",
  ], 0.7, 5.55, 12.0, 1.45, 12);
}

// モーション呼び出し
{
  const s = content("「call motion」: RCB-4 のモーションを MuJoCo で再生");
  vid(s, "kxrl4d_motion", 0.55, 1.2, 4.9, 4.0, "kxrl4d: RC歩行前 ×3 → 左旋回 ×3 → 挨拶 → 喜ぶ");
  vid(s, "kxrl6_motion", 5.6, 1.2, 4.9, 4.0, "kxrl6: RC歩行前 ×4 → 左旋回 ×3 → 手を振る → 威嚇");
  card(s, 10.7, 1.2, 2.1, 5.6, "F4F6F9");
  txt(s, "流れ", 10.85, 1.3, 1.8, 0.35, { fontSize: 14, bold: true });
  bullets(s, [
    "スマホ: モーションを選んで call motion",
    "M5: RCB-4 にモーション番号の呼び出しを送る",
    "RCB-4: 自分の ROM のモーションを実行（M5 は待つだけ）",
  ], 10.85, 1.7, 1.85, 4.9, 12);
  txt(s, "動画の作り方: Heart to Heart のプロジェクト（projects/Hello_<robot>/*.h4p）を eusview/export-motions.l の RCB-4 エミュレータでコマ（50 fps）にし、MJCF の各関節に位置サーボ（kp 25 N·m/rad・最大 0.656 N·m = 学習と同じ）を付けて目標角として与えた（tools/mj_motion.py）。違う脚・腕・胴体どうしの衝突あり（学習と同じ設定）。",
    0.55, 5.85, 10.0, 1.0, { fontSize: 12, color: HEX.accent6 });
}

// 方策・機種選択・カメラ
{
  const s = content("方策の入れ替え・機種選択・M5StickV の設定（kxrms）");
  fit(s, "kxrms_robots_grid.png", 0.55, 1.2, 2.7, 5.0);
  txt(s, "候補ロボット（/robots）", 0.55, 6.25, 2.7, 0.3, { fontSize: 11, color: HEX.accent6, align: "center" });
  fit(s, "kxrms_m5v.png", 3.45, 1.2, 2.7, 5.0);
  txt(s, "M5StickV（/m5v）", 3.45, 6.25, 2.7, 0.3, { fontSize: 11, color: HEX.accent6, align: "center" });
  card(s, 6.45, 1.2, 6.35, 5.65, "F4F6F9");
  bullets(s, [
    { t: "機種選択", b: true, nob: true, c: HEX.accent3, fs: 15 },
    "M5 が RCB-4 のつながっているサーボ ID を読み、各機種との違い（diff）が小さい順に並べる",
    "選ぶと three.js で 3D プレビュー → 「この子に決める」で NVS に保存して再起動",
    { t: "方策", b: true, nob: true, c: HEX.accent2, fs: 15 },
    "upload: PC で作った .bin を flash に保存 / load・delete: 保存済み / fetch: GitHub の downloadable_policies（manifest.json）から取得。ページを開くと最新を自動で取ってくる",
    { t: "M5StickV", b: true, nob: true, c: HEX.accent1, fs: 15 },
    "検出（レジスタ 0x00）: AprilTag・顔/物体・赤/緑ブロブ・AprilTag 3D・キューブ色・白 LED",
    "喋る（0xFE）: AprilTag・顔・キューブを見つけたら SD の wav を再生",
  ], 6.65, 1.35, 6.0, 5.45, 12.5);
}

// 音声
{
  const s = content("声でも動かせる: スマホの音声認識と ATOM Echo");
  box(s, 0.6, 1.4, 2.8, 1.5, "スマホ 🎤 話す", "webkitSpeechRecognition\n（HTTPS が必要）", HEX.accent2);
  box(s, 4.3, 1.4, 3.6, 1.5, "M5 の HTTPS 443", "*.local-ip.sh のワイルドカード証明書を取得\nhttps://192-168-1-23.local-ip.sh/", HEX.accent1, { sfs: 10.5 });
  box(s, 8.8, 1.4, 3.9, 1.5, "call motion", "「5番」/ モーション名 / 読み\n（ぜんしん・ひだりせんかい …）", HEX.accent3);
  arrow(s, 3.4, 2.15, 4.3, 2.15, "", HEX.accent2);
  arrow(s, 7.9, 2.15, 8.8, 2.15, "", HEX.accent1);
  box(s, 0.6, 3.9, 2.8, 1.5, "PC 側 ATOM Echo", "ボタンで 1 秒録音\n8 kHz・16 bit", HEX.accent4);
  box(s, 4.3, 3.9, 3.6, 1.5, "ロボット側 AtomS3 / Echo", "Edge Impulse のキーワード認識\naisatsu・mae・ushiro・hidari・migi", HEX.accent1, { sfs: 10.5 });
  box(s, 8.8, 3.9, 3.9, 1.5, "RCB-4 のモーション", "挨拶 20・前 0・後 1・左 2・右 3\n（PC は使わない）", HEX.accent3);
  arrow(s, 3.4, 4.65, 4.3, 4.65, "ESP-NOW", HEX.accent4, { labw: 1.0 });
  arrow(s, 7.9, 4.65, 8.8, 4.65, "", HEX.accent1);
  bullets(s, [
    "HTTPS は M5 がインターネットにつながる Wi-Fi にいるときだけ（AP なしモードでは使えない）。HTTP のままでもスマホのキーボードの音声入力で「実行」できる",
    "ATOM Echo の音声は atom/echo_echo・s3_echo_bridge・s3_echo_with_I2C。学習データは atom/edge_impulse",
  ], 0.6, 5.8, 12.1, 1.1, 13);
}

// ======================================================================
sectionSlide("PC から操縦する", "ESP-NOW ブリッジ・Wi-Fi（UDP / TCP）・EusLisp", "03");

{
  const s = content("システム構成: PC ⇔ ロボット（4 通り）");
  box(s, 0.55, 2.4, 2.2, 2.5, "PC", "Ubuntu / WSL\nirteusgl\n（rcb4interface.l\natominterface.l）\nPython", HEX.dk2);
  const rows = [
    ["A. ESP-NOW（おすすめ）", "USB → ATOM Echo ⇒ ESP-NOW ch1 ⇒ M5StickC / AtomS3 → RCB-4", "往復 10〜20 ms・ACK と再送つき", HEX.accent4],
    ["B. Wi-Fi UDP 9000", "policy_teleop.py → M5（POLICY モード）", "9 バイト指令 / 34 バイト応答", HEX.accent2],
    ["C. Wi-Fi TCP 4000", "socat で /dev/ttyKXR0 → AtomS3（s3_wifi_captiv）→ RCB-4", "USB と同じ使い方", HEX.accent2],
    ["D. USB", "AtomS3 の BRIDGE モード（または純正 Dual USB Adapter）", "まずはこれで動作確認", HEX.accent6],
  ];
  rows.forEach((r, i) => {
    const y = 1.2 + i * 1.25;
    arrow(s, 2.75, 3.65, 3.55, y + 0.55, "", r[3], { lw: 1.5 });
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 3.6, y, w: 6.9, h: 1.1, rectRadius: 0.08, fill: { color: "FFFFFF" }, line: { color: r[3], width: 1.75 }, objectName: nm("route") });
    txt(s, r[0], 3.8, y + 0.08, 6.5, 0.38, { fontSize: 15, bold: true, color: r[3] });
    txt(s, r[1], 3.8, y + 0.45, 6.5, 0.36, { fontSize: 12 });
    txt(s, r[2], 3.8, y + 0.78, 6.5, 0.3, { fontSize: 11, color: HEX.accent6 });
    arrow(s, 10.5, y + 0.55, 11.05, 3.65, "", r[3], { lw: 1.5 });
  });
  box(s, 11.05, 2.6, 1.75, 2.1, "ロボット", "M5\n↓ UART\nRCB-4", HEX.accent3);
  txt(s, "A・C・D は RCB-4 のバイト列をそのまま通すので、rcb4interface.l の機能（angle-vector・モーション・IK・実機角度の読み出し）が全部そのまま動く。B はロボットの M5 で方策を動かし、PC は指令を出すだけ。",
    0.55, 6.3, 12.2, 0.6, { fontSize: 12, color: HEX.dk2 });
}

// EusLisp
{
  const s = content("PC の EusLisp: 実機の角度と姿勢を irtviewer に出す・動かす");
  code(s, ";; A. ESP-NOW（ATOM Echo は FTDI のシリアル番号で自動検出）\n$ cd ~/kxreus\n$ irteusgl atom/echo_m5stickc_kxr5s/echo-kxrl4t.l\n1.irteusgl$ (echo-init)              ; モデル・viewer・RCB-4 初期化\n2.irteusgl$ (send *ri* :timer-on)    ; 0.1 秒ごとに実機角度+IMU 姿勢\n3.irteusgl$ (send *ri* :timer-off)\n4.irteusgl$ (echo-imu-mount :yaw 90) ; M5 の向き\n\n;; 一般形（USB / ESP-NOW / TCP の /dev/ttyKXR0）\n(load \"rcb4robots.l\") (load \"atominterface.l\")\n(make-kxr-robot-from-hardware)       ; サーボ ID から機種を判定\n(send *ri* :scan-m5stickv-i2c)\n(send *ri* :timer-on)\n(send *ri* :angle-vector (send *robot* :reset-pose) 1000)\n(send *ri* :call-motion 0)           ; RCB-4 のモーション 0\n\n;; C. Wi-Fi TCP: sudo ./connect_bridge.sh <ip> 4000\n(send *ri* :rcb4-open :exec t :devname \"ttyKXR0\" :baud 1250000)",
    0.55, 1.2, 7.4, 5.65, 11);
  vid(s, "kxrl4t_irt", 8.2, 1.2, 4.6, 4.6, "kxrl4t のモーションを EusLisp モデルで再生（irtviewer）");
  bullets(s, [
    ":timer-on の姿勢は M5 の IMU（0x90）を Madgwick フィルタに通したもの",
    "M5StickV の検出は :m5stickv-*（AprilTag の方向、キューブの姿勢など）",
  ], 8.2, 6.1, 4.6, 0.85, 11.5);
}

// policy_teleop
{
  const s = content("PC の Python: キーボードで方策を動かす");
  code(s, "$ cd atom_phone/atom_common/tools\n$ ./policy_teleop.py                 # mDNS で探す（_kxratom._udp）\n$ ./policy_teleop.py 192.168.1.23    # LCD に出ている IP\n$ ./policy_teleop.py /dev/ttyACM0    # USB でも同じ\n\n  r      開始（初期姿勢 → 方策で立つ）\n  w / s  前進の速さ 上げる / 下げる\n  a / d  左 / 右 旋回\n  g / h  起立 / 着座\n  space  hold（方策は動いたまま初期姿勢へ）\n  f      全サーボ脱力\n  q      終了（脱力してから）\n\n$ ./log_server.py      # 8787 番。スマホのログを受け取る\n  → atom_phone/field_logs/<robot>/<日付>/<session>.jsonl",
    0.55, 1.2, 7.0, 5.65, 12);
  card(s, 7.8, 1.2, 5.0, 5.65, "F4F6F9");
  txt(s, "使いどころ", 8.0, 1.35, 4.6, 0.4, { fontSize: 16, bold: true });
  bullets(s, [
    "スマホと同じ指令（vx, vy, wz）を PC から。横移動 vy も出せる",
    "M5 の POLICY モードが前提（ボタン長押しで切り替え）",
    "テレメトリ 34 バイトを表示（状態・ループ時間・重力）",
    "実機で取ったログ（field_logs）は walking-kxr-rl から読める（シンボリックリンク）→ 次の学習に使う",
    "方策の書き出し: tools/export_policy.py（ONNX → C ヘッダ。onnxruntime と出力を照合してから）",
  ], 8.0, 1.85, 4.6, 4.9, 13);
}

// ======================================================================
sectionSlide("インストール", "必要なもの・書き込み・ペアリング", "04");

{
  const s = content("必要なもの（PC 1 台に 1 回）");
  table(s, [
    ["もの", "用途", "入れ方"],
    ["PlatformIO（pio）", "AtomS3 / M5StickC のファームウェア（kxrms・kxr5s・atom_phone）", "pip install platformio（または VS Code 拡張）"],
    ["arduino-cli + m5stack:esp32", "ATOM Echo・atom/ のブリッジ", "board URL: static-cdn.m5stack.com/…/package_m5stack_index.json"],
    ["Python3 + pyserial", "wifi_setup.py・policy_teleop.py・maixpy_upload.py", "pip3 install pyserial"],
    ["esptool", "MAC の読み出し（get_my_mac.sh）", "pip3 install esptool"],
    ["jskeus（irteusgl）", "EusLisp の rcb4interface・irtviewer", "kxreus の README（make roseus など）"],
    ["udev ルール", "FTDI（0403:6001）などを一般ユーザで", "udevs/ のルールを /etc/udev/rules.d へ"],
    ["WSL の場合", "USB を WSL に渡す", "usbipd attach --wsl --busid <BUSID>（atom/echo_m5stickc_kxr5s/wsl）"],
    ["uv（学習・シミュレーション）", "walking-kxr-rl・MuJoCo", "最初の uv run で venv ができる"],
  ], 0.55, 1.25, 12.2, [3.0, 4.6, 4.6], { fs: 12 });
}

{
  const s = content("書き込み: どこで何を実行するか");
  table(s, [
    ["書くもの", "場所", "コマンド", "メモ"],
    ["M5StickC（ロボット）", "m5stack/m5stickc_m5stickv_kxrms/m5stickc", "./flash.sh /dev/ttyUSB0", "env m5stickc・espressif32@6.13.0 に固定"],
    ["AtomS3（ロボット）", "m5stack/atoms3_m5stickv_kxrms/atoms3", "pio run -e m5stack-atoms3 -t upload --upload-port /dev/ttyACM0", "--no-stub（AtomS3 の USB で確実）"],
    ["AtomS3（第1世代）", "atom_phone/atom_rcb4_bridge_<robot>", "./flash.sh /dev/ttyACM0", "機種ごとに ROBOT_NAME が入る"],
    ["M5StickV 左目 / 右目", "m5stack/*/m5stickv", "./flash.sh /dev/ttyUSB1 0x24（右は 0x25）", "初回は SD に wav 17 個（数分）"],
    ["PC 側 ATOM Echo", "atom/echo_m5stickc_kxr5s/atom_echo_pc", "./flash.sh /dev/ttyUSB0", "robot_mac.h に相手の MAC"],
    ["Wi-Fi 設定", "atom_phone/atom_common/tools", "./wifi_setup.py --ssid … --password … <port>", "スマホからでもよい"],
    ["方策（任意）", "スマホの操縦ページ", "upload / fetch", "または export_policy.py でビルドに入れる"],
  ], 0.55, 1.25, 12.2, [2.3, 3.6, 3.9, 2.4], { fs: 11.5 });
  txt(s, "書き込み後: M5 のボタン長押しで BRIDGE → STATUS → POLICY（M5StickC は ROBOT も）。機種は ROBOT モード、シリアルの robot <name>、または候補ロボットページで選ぶ。",
    0.55, 6.3, 12.2, 0.6, { fontSize: 12.5, color: HEX.dk2 });
}

{
  const s = content("ESP-NOW のペアリング（PC 用ブリッジ）");
  box(s, 0.7, 1.5, 3.0, 1.6, "ATOM Echo（PC 側）", "ベース MAC\n例 64:b7:08:80:30:00", HEX.accent4);
  box(s, 9.6, 1.5, 3.0, 1.6, "M5StickC（ロボット）", "SoftAP MAC = ベース + 1\n例 24:a1:60:46:ef:ed", HEX.accent1);
  arrow(s, 3.7, 2.3, 9.6, 2.3, "ESP-NOW ch1（1 対 1）", HEX.accent4, { both: true, labw: 3 });
  code(s, "# 1. お互いの MAC を読む（esptool read-mac）\n$ atom/echo_m5stickc_kxr5s/atom_echo_pc/get_my_mac.sh /dev/ttyUSB0   # → m5stickc/lib/espnow_link/pc_mac.h\n$ atom/echo_m5stickc_kxr5s/m5stickc/get_my_mac.sh /dev/ttyUSB1       # → atom_echo_pc/…/robot_mac.h（+1 した値）\n# 2. 両方に書き込む\n$ (cd atom_echo_pc && ./flash.sh /dev/ttyUSB0); (cd m5stickc && ./flash.sh /dev/ttyUSB1)\n# 3. 確認: RCB-4 のバージョン問い合わせ 03 FD 00 → \"CB-4 V1.0\"\n$ atom_phone/atom_common/tools/rcb4_bridge_test.py",
    0.7, 3.5, 11.9, 2.0, 11);
  bullets(s, [
    { t: "M5StickC に Wi-Fi の認証情報が残っていると STA で研究室の AP に入り、チャンネルがずれて送れない（Peer channel is not equal to the home channel）→ シリアルで net! で消す", c: HEX.accent5 },
    "M5StickC は SoftAP の口で送るので、送信元は「ベース MAC + 1」。ATOM Echo は MAC が違うパケットを捨てる",
  ], 0.7, 5.75, 11.9, 1.2, 13);
}

// ======================================================================
sectionSlide("ロボットごとのデモと動き", "モデル・操縦画面・irtviewer（運動学）・MuJoCo（物理）", "05");

const ROBOTS = [
  { r: "kxrl4d", title: "kxrl4d（4 足・恐竜型）", board: "M5StickC + M5UnitV", fw: "m5stack/m5stickc_m5stickv_kxrms/m5stickc",
    phone: ["スティック: 歩行方策（全方向）", "rise: 起き上がり方策（getup）", "call motion: RC歩行・挨拶・威嚇・ものを掴む・放り投げる …（30 個）"],
    expect: "RC歩行前は 3 周で約 17 cm 前進、左旋回はその場で向きを変える。背中の M5StickC と頭のグリッパ根元の M5UnitV を載せた新しいモデル（kxrl4d-c）では前の方策は 100% 転んだので、omni-v3 から 1500 回追加学習した omni-bp1 を配布: 前 0.20・後 0.19・横 0.18〜0.19 m/s・旋回 0.22〜0.23 rad/s（指令 0.23 m/s・0.24 rad/s、自己衝突あり、転倒なし）",
    v: ["kxrl4d_irt", "kxrl4d_motion", has("kxrl4d_omni_free.mp4") ? "kxrl4d_omni_free" : "kxrl4d_omni_v2"] },
  { r: "kxrl4t", title: "kxrl4t（4 足・亀型）", board: "M5StickC + M5StickV（頭）", fw: "m5stack/m5stickc_m5stickv_kxrms/m5stickc",
    phone: ["スティック: 歩行方策（4 本の肢でトロット）", "call motion: 一定歩行・旋回・手を振る・バタバタ・首を振る（17 個）", "PC: echo-kxrl4t.l で実機角度と IMU 姿勢"],
    expect: "脚が股 2 軸だけなので一歩が小さい。RCB-4 の前進モーションは 1 周約 4 cm。背中の M5StickC と頭の M5StickV を載せた kxrl4t-c で omni-v1 から追加学習（最初の 500 回は立ち止まる方策になったので、追跡の幅を狭め進んだ距離の報酬を足して 1000 回）。omni-bp1: 前後 0.12・横 0.07〜0.08 m/s・旋回 0.08〜0.11 rad/s（指令 0.15 m/s・0.24 rad/s、転倒なし）→ omni-v1 より前後は速い（0.08 → 0.12）が旋回は弱い",
    v: ["kxrl4t_irt", "kxrl4t_motion", has("kxrl4t_omni_v1.mp4") ? "kxrl4t_omni_v1" : "kxrl4t_omni"] },
  { r: "kxrl6", title: "kxrl6（6 脚）", board: "M5StickC + M5StickV（背中のヘッド）", fw: "m5stack/m5stickc_m5stickv_kxrms/m5stickc",
    phone: ["スティック: 歩行方策（トライポッド）", "call motion: RC歩行・高姿勢歩行・手を振る・バタバタ・威嚇（24 個）"],
    expect: "6 本足なので倒れにくい。RC歩行前 4 周で約 20 cm 前進。背中に m5stickv-kxrl6-head（前に M5StickV・板の上に M5StickC）を載せた kxrl6-c で omni-v1 から 1500 回追加学習した omni-bp1: 前 0.14・後 0.18・横 0.17〜0.21 m/s・旋回 0.18 rad/s（指令 0.24、転倒なし。前の方策のままでは前 0.07 で曲がっていった）",
    v: ["kxrl6_irt", "kxrl6_motion", has("kxrl6_omni_v1.mp4") ? "kxrl6_omni_v1" : "kxrl6_omni"] },
  { r: "kxrl2g", title: "kxrl2g（2 足・グリッパ付き）", board: "AtomS3（逆さ付け）+ M5StickV", fw: "m5stack/atoms3_m5stickv_kxrms/atoms3",
    phone: ["スティック: 歩行方策（2 足・脚 5 軸）", "call motion: 微細歩行・高速歩行・挨拶・腕立て・シュート …（56 個）"],
    expect: "MuJoCo で RCB-4 のモーションをそのまま流すと、微細歩行と手を振るは立ったまま、高速歩行・挨拶（お辞儀）・喜ぶは前に倒れた。実機でもこの 3 つは倒れやすいと考えて、まずは微細歩行と方策歩行で試す。AtomS3 と頭の M5StickV を載せた kxrl2g-s3 では前の omni-v4 が 100% 転ぶので追加学習した omni-bp1 を配布: 前 0.18・後 0.21 m/s（指令 0.24）、転倒なし。横 0.04〜0.08 m/s・旋回 0.02〜0.05 rad/s と弱いので、まずは前後の歩行として使う",
    v: ["kxrl2g_irt", "kxrl2g_motion", has("kxrl2g_omni_free.mp4") ? "kxrl2g_omni_free" : "kxrl2g_omni_ft"] },
  { r: "kxrl2s", title: "kxrl2s（2 足・脚 6 軸）", board: "（M5 未対応・MuJoCo のみ）", fw: "walking-kxr-rl: urdfs/kxrl2s（eus2urdf.l で models/kxrl2s.l から作成）",
    phone: ["脚 6 軸 ×2・腕 8 軸 ×2（グリッパ付き）・首 2 軸、30 関節", "全方向方策は新しく学習（M5 用 .bin は未配布）"],
    expect: "自己衝突ありで新規 4000 回 → 追加学習 7 段（計 20000 回）。立ち姿勢で腕が太もものすぐ横にあり前に踏み出すと当たるので、腕を 0.3 rad 外に開いた立ち姿勢にし、前進だけを先に学習してから全方向に戻した。結果: 前 0.19・後 0.19・横 0.22 m/s・旋回 0.21〜0.23 rad/s（指令 0.24）、転倒なし、腕・脚どうしの接触 0%。斜め指令では前方向がまだ 0.05 m/s と弱い",
    v: ["kxrl2s_omni"] },
  { r: "kxra6g", title: "kxra6g（腕付け替え型）", board: "AtomS3 + M5StickV ×2", fw: "m5stack/m5stickc_m5stickv_kxrms/m5stickc（POLICY = モーション表）",
    phone: ["POLICY モードは今は脚の種類（l2l2・l2l5・l2l6・mw4）に合わせて RCB-4 のモーション表 0〜3 を呼ぶ（全方向方策は MuJoCo で学習済み・M5 には未配布）", "call motion: 高速歩行・挨拶・パンチ・逆立ち …（63 個）"],
    expect: "irtviewer で見ると XL2G のモーションが腕 6 軸の体でも破綻なく動く。MuJoCo では、頭に M5StickV を 2 個載せた kxra6g-s3 で脚だけを使う全方向方策 leg-v1 を学習（腕は地面に着けない、3000 回）: 前 0.13・後 0.15・横 0.12〜0.13 m/s・旋回 0.08〜0.11 rad/s（指令 0.13 m/s・0.24 rad/s）、転倒 6%（自己衝突ありの評価では 0%）。腕が空くのでグリッパで物を持ったまま歩ける。旋回を強める追加学習は逆に悪くなったので採らなかった",
    v: ["kxra6g_irt", "kxra6g_omni"] },
];
ROBOTS.forEach((R) => {
  const s = content(R.title);
  // 左: モデル+情報
  card(s, 0.55, 1.2, 3.55, 5.65, "F4F6F9");
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.7, y: 1.32, w: 3.25, h: 2.3, rectRadius: 0.08, fill: { color: "FFFFFF" }, line: { color: "FFFFFF" }, objectName: nm("imgbg") });
  fit(s, `model_${R.r}.png`, 0.75, 1.35, 3.15, 2.25);
  pill(s, R.board, 0.7, 3.75, 3.25, HEX.accent1, { fs: 11 });
  txt(s, R.fw, 0.7, 4.15, 3.25, 0.5, { fontSize: 10, color: HEX.accent6, fontFace: MONO });
  bullets(s, R.phone, 0.7, 4.65, 3.3, 2.15, 11.5);
  // 右: 2x2（左上 irtviewer・右上 call motion・左下 方策・右下 期待される動き）
  const vs = R.v.filter((v) => has(v + ".mp4"));
  const caps = { irt: "irtviewer（EusLisp モデル・運動学）", motion: "MuJoCo: call motion（物理）", omni: "MuJoCo: スティック → 方策（物理）" };
  const cap = (v) => caps[v.split("_")[1]];
  const cells = [[4.3, 1.2], [8.6, 1.2], [4.3, 4.1], [8.6, 4.1]];
  if (vs.length === 1) {
    vid(s, vs[0], 4.3, 1.2, 5.3, 5.65, cap(vs[0]));
  } else {
    vs.forEach((v, i) => vid(s, v, cells[i][0], cells[i][1], 4.2, 2.8, cap(v)));
  }
  const ex = vs.length === 1 ? { x: 9.85, y: 1.2, w: 2.95, h: 5.65 } : (vs.length === 3 ? { x: 8.6, y: 4.1, w: 4.2, h: 2.75 } : { x: 4.3, y: 4.1, w: 8.5, h: 2.75 });
  card(s, ex.x, ex.y, ex.w, ex.h, "EAF3FB");
  txt(s, "実機で期待する動き", ex.x + 0.15, ex.y + 0.1, ex.w - 0.3, 0.35, { fontSize: 13.5, bold: true, color: HEX.accent2 });
  txt(s, R.expect, ex.x + 0.15, ex.y + 0.5, ex.w - 0.3, ex.h - 0.6, { fontSize: 12 });
});

// ======================================================================
sectionSlide("kxrl2s シリーズ（専用ファーム）", "atoms3_m5stickv_kxrl2s: スマホ操縦＋PC 側ブリッジとの自動ペアリング＋PC での方策実行・足平違いのバリエーション kxrl2s-xx", "06");

// システム構成図
{
  const s = content("kxrl2s シリーズのシステム構成と、各要素に置くプログラム");
  const D = "m5stack/atoms3_m5stickv_kxrl2s/";
  txt(s, "フォルダはすべて " + D + " の下", 0.55, 1.0, 12.2, 0.3, { fontSize: 12, color: HEX.accent6 });
  // スマホ・GitHub
  box(s, 0.55, 1.45, 2.85, 1.75, "スマホ（ブラウザ）", "操縦ページ https://kxrl2s.local/\nファームが配信（atoms3/lib/web/web_page.h）\nインストール不要", HEX.accent2, { sfs: 10.5 });
  box(s, 0.55, 4.75, 2.85, 1.75, "GitHub（raw）", "downloadable_policies/\nkxrl2s/・kxrl2s-xx/\nmanifest.json と *.bin", HEX.accent6, { sfs: 11 });
  arrow(s, 1.975, 4.75, 1.975, 3.2, "方策の\nダウンロード", HEX.accent6, { labw: 1.2, dx: 0.75, dy: 0.2, lfs: 10 });
  // ロボット
  card(s, 3.95, 1.35, 5.0, 5.55, "EEF6F1");
  txt(s, "ロボット kxrl2s（30 関節・サーボ 28 個）", 4.1, 1.42, 4.7, 0.3, { fontSize: 12.5, bold: true, color: HEX.accent3 });
  box(s, 4.15, 1.8, 4.6, 1.9, "AtomS3（背中）", "atoms3/（PlatformIO env m5stack-atoms3）\n組み込み方策（観測 101 → 行動 30）を 50 Hz で実行\nlib/policy・policy_mode（方策・サーボ・IMU）\nlib/web・net（スマホのページ）\nlib/espnow_link（ペアリング・PC 方策）", HEX.accent1, { sfs: 11 });
  box(s, 4.15, 4.05, 2.2, 1.25, "M5StickV（頭）", "m5stickv/\nobject_detection_\nI2C_slave.py", HEX.accent3, { sfs: 10, tfs: 12.5 });
  box(s, 6.55, 4.05, 2.2, 1.25, "RCB-4", "サーボ 28 個（ICS）\nグリッパは歩行では不使用", HEX.accent3, { sfs: 10, tfs: 12.5 });
  arrow(s, 5.25, 3.7, 5.25, 4.05, "I2C", HEX.accent3, { both: true, labw: 0.6, dx: 0.45, dy: 0.25, lfs: 10 });
  arrow(s, 7.65, 3.7, 7.65, 4.05, "UART", HEX.accent3, { both: true, labw: 0.7, dx: 0.5, dy: 0.25, lfs: 10 });
  fit(s, "model_kxrl2s.png", 4.15, 5.4, 4.6, 1.45);
  // PC 側
  box(s, 9.5, 1.45, 3.3, 1.9, "PC 側ブリッジ", "AtomS3 または ATOM Echo\npc_bridge/（env atoms3 / echo）\nチャネル 1〜13 を巡回して\nロボットを見つけ自動ペアリング", HEX.accent4, { sfs: 10.5 });
  box(s, 9.5, 4.0, 3.3, 2.9, "PC", "tools/pc_policy.py\n  方策（ONNX / .bin）を PC で実行\natominterface.l\n  RCB-4 をそのまま中継（RAW）\ntools/make_spec.py・export_*.py\n  学習結果を M5 用に変換", HEX.dk2, { sfs: 10.5 });
  // 通信
  arrow(s, 3.4, 2.3, 4.15, 2.3, "Wi-Fi\nHTTPS", HEX.accent2, { both: true, labw: 0.75, dy: -0.15, lfs: 10 });
  arrow(s, 8.75, 2.4, 9.5, 2.4, "ESP-NOW", HEX.accent4, { both: true, labw: 0.75, dy: -0.2, lfs: 9.5 });
  arrow(s, 11.15, 3.35, 11.15, 4.0, "USB", HEX.accent4, { both: true, labw: 0.6, dx: 0.45, dy: 0.25, lfs: 10 });
}

// フォルダとプログラム
{
  const s = content("どこに何を書き込むか: フォルダとプログラムの対応");
  table(s, [
    ["置く場所", "フォルダ（atoms3_m5stickv_kxrl2s/）", "主なプログラム", "役割"],
    ["ロボットの背中\nAtomS3", "atoms3/", "src/main.cpp・lib/policy（組み込み方策\npolicy_*_kxrl2swalk.h）・lib/policy_mode・\nlib/espnow_link・lib/web/web_page.h", "方策の実行・サーボ・IMU・\nスマホのページ・ESP-NOW"],
    ["ロボットの頭\nM5StickV", "m5stickv/", "object_detection_I2C_slave.py\nmaixpy_upload.py・sd_clips/", "カメラで検出（I2C 0x24）\n見つけたら喋る"],
    ["PC の USB\nAtomS3 / ATOM Echo", "pc_bridge/", "src/main.cpp\nkxr_espnow_proto.h（ロボット側と同じもの）", "ロボットの探索・ペアリング・\nUSB ⇔ ESP-NOW の中継"],
    ["PC（実行）", "tools/", "pc_policy.py", "PC で方策を実行（50 Hz）"],
    ["PC（変換）", "tools/・spec/kxrl2s/", "make_spec.py → export_policy.py（組み込み）\nexport_policy_upload.py（.bin）・bin2pt.py（検証）", "学習結果（ONNX）を\nM5 用に変換・確認"],
    ["GitHub", "downloadable_policies/kxrl2s/", "manifest.json・kxrl2s_walk_omni_v1.bin", "スマホからダウンロード"],
    ["書き込み", "flash.sh", "./flash.sh（ロボット）・./flash.sh bridge・\n./flash.sh echo", "PlatformIO で書き込む"],
  ], 0.55, 1.2, 12.2, [1.9, 2.75, 4.65, 2.9], { fs: 11 });
  txt(s, "方策の学習は walking-kxr-rl（ina-24）。robot kxrl2s の ONNX を spec/ に置いて変換する。プロトコルは atoms3/lib/espnow_link/kxr_espnow_proto.h、使い方は README.md。",
    0.55, 6.4, 12.2, 0.5, { fontSize: 12, color: HEX.accent6 });
}

// 使い方 4 通り
{
  const s = content("使い方: 4 通りの動かし方");
  const U = [
    ["1", "スマホだけで歩かせる", HEX.accent2, "組み込み方策をロボットの中で実行",
      ["POLICY モードにする（ボタン長押し）", "LCD の QR → Wi-Fi 設定 → 操縦ページ", "RISE → RUN → スティック（前後・旋回）", "「横」ボタンで左右が横移動に"], null],
    ["2", "方策を入れ替える", HEX.accent6, "バリエーション kxrl2s-xx もここから",
      ["ダウンロード欄から omni-v1 などを選ぶ", "フォルダは機種名で自動選択（kxrl2s / kxrl2s-xx）", "手元の .bin はアップロード欄から", "アクタ「uploaded」を選んで RUN"], null],
    ["3", "PC で方策、スマホで操縦", HEX.accent4, "ネットワークを PC で計算・指令はスマホ",
      ["ブリッジを PC に挿す（LED 緑 = ペア済み）", "pc_policy.py を起動 → スマホで RISE・RUN", "ページ上部に PC policy（rtt・miss）"],
      "uv run --with pyserial --with numpy --with onnxruntime \\\n tools/pc_policy.py --port /dev/ttyACM0 \\\n --policy spec/kxrl2s/kxrl2s_walk_omni_v1.onnx"],
    ["4", "PC だけで動かす・EusLisp", HEX.dk2, "スマホなし",
      ["--cmd VX VY WZ で PC から歩行指令", "atominterface.l の :com-open にブリッジのポート", "（起動直後は RCB-4 をそのまま中継）"],
      "tools/pc_policy.py --port /dev/ttyACM0 \\\n --policy …/kxrl2s_walk_omni_v1.bin --cmd 0.15 0 0"],
  ];
  U.forEach((u, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 0.55 + col * 5.0, y = 1.2 + row * 2.85, w = 4.85, h = 2.72;
    card(s, x, y, w, h, "F4F6F9");
    s.addShape(pres.shapes.OVAL, { x: x + 0.15, y: y + 0.12, w: 0.5, h: 0.5, fill: { color: u[2] }, line: { color: u[2] }, objectName: nm("dot") });
    txt(s, u[0], x + 0.15, y + 0.12, 0.5, 0.5, { fontSize: 17, bold: true, color: "FFFFFF", align: "center", valign: "middle" });
    txt(s, u[1], x + 0.78, y + 0.1, w - 0.9, 0.34, { fontSize: 15, bold: true, color: u[2] });
    txt(s, u[3], x + 0.78, y + 0.43, w - 0.9, 0.28, { fontSize: 10.5, color: HEX.accent6 });
    bullets(s, u[4], x + 0.2, y + 0.8, w - 0.35, u[5] ? 1.05 : 1.8, 12);
    if (u[5]) code(s, u[5], x + 0.2, y + 1.85, w - 0.4, 0.78, 9.5);
  });
  fit(s, "kxrl2s_page.png", 10.7, 1.2, 2.1, 4.75);
  txt(s, "操縦ページ（kxrl2s・PC で方策実行中の表示。模擬サーバで撮影）", 10.6, 6.0, 2.3, 0.8, { fontSize: 10, color: HEX.accent6, align: "center" });
}

// ペアリングと PC 方策実行の流れ
{
  const s = content("ESP-NOW の自動ペアリングと、PC で方策を動かすときの流れ");
  const X = { pc: 1.5, br: 4.9, rb: 8.3 };
  [["PC（pc_policy.py）", X.pc, HEX.dk2], ["ブリッジ（pc_bridge）", X.br, HEX.accent4], ["ロボット（atoms3）", X.rb, HEX.accent1]].forEach(([t, x, c]) => {
    pill(s, t, x - 1.3, 1.15, 2.6, c, { h: 0.4, fs: 12 });
    s.addShape(pres.shapes.LINE, { x, y: 1.55, w: 0, h: 5.35, line: { color: "B8C2CF", width: 1.25, dashType: "dash" }, objectName: nm("lifeline") });
  });
  const msg = (from, to, y, label, color, o = {}) => arrow(s, X[from], y, X[to], y, label, color, { labw: 4.6, lfs: 10.5, dy: 0.1, ...o });
  msg("br", "rb", 2.05, "PROBE（ch1〜13 を巡回・ブロードキャスト）", HEX.accent4);
  msg("rb", "br", 2.55, "HELLO（名前 kxrl2s・観測 101 / 行動 30）", HEX.accent1);
  msg("br", "rb", 3.05, "PAIR", HEX.accent4);
  msg("rb", "br", 3.55, "PAIR_ACK（使用中なら拒否）", HEX.accent1);
  msg("pc", "br", 4.1, "FRAMED モードへ（C0 KXPC1 C0）", HEX.dk2);
  msg("pc", "rb", 4.6, "CLAIM（0.1 秒ごと）", HEX.dk2);
  card(s, 0.3, 4.95, 9.3, 1.9, "F2ECFA");
  txt(s, "毎制御周期（50 Hz）", 0.4, 5.0, 2.2, 0.3, { fontSize: 11, bold: true, color: HEX.accent4 });
  msg("rb", "pc", 5.6, "OBS（観測 101 個 × int16・seq）", HEX.accent1);
  msg("pc", "rb", 6.3, "ACT（行動 30 個 × int16・同じ seq）", HEX.dk2);
  card(s, 9.85, 1.15, 2.95, 5.7, "FBF3EA");
  txt(s, "安全のための動作", 10.0, 1.25, 2.7, 0.35, { fontSize: 13.5, bold: true, color: HEX.accent1 });
  bullets(s, [
    "ACT が 12 ms 以内に来なければ前回の行動を使う",
    "5 回（100 ms）続いたら組み込み方策に戻って歩き続ける",
    "CLAIM が 300 ms 途絶えたら PC の制御を解除（Ctrl-C でも同じ）",
    "PC の行動は ±8 に制限、さらに関節の可動範囲で制限",
    "使用中（3 秒以内に通信あり）のロボットは別のブリッジの PAIR を拒否",
    "ロボットが SoftAP でもルーター接続中でも、そのチャネルで見つかる",
  ], 10.0, 1.7, 2.7, 5.1, 11.5);
}

// バリエーション追加と現状
{
  const s = content("バリエーション kxrl2s-xx の追加手順と現在の状態");
  card(s, 0.55, 1.2, 6.3, 5.65, "F4F6F9");
  txt(s, "足平を変えた kxrl2s-xx を足すとき", 0.75, 1.3, 5.9, 0.36, { fontSize: 15, bold: true, color: HEX.accent3 });
  bullets(s, [
    "walking-kxr-rl に robot/mjcf/kxrl2s-xx/（MJCF と home.json）を作って学習し、ONNX を書き出す",
    "tools/make_spec.py kxrl2s-xx で spec/kxrl2s-xx/ を作る（関節構成が同じなら組み込みヘッダは作り直さなくてよい）",
    "policy.h の RobotId、policy.cpp の kRobots[]（KXRL2S_ROW）、policy_mode.cpp の kSequenceSets[]（KXRL2S_SEQ）に 1 行ずつ足す",
    "export_policy_upload.py で .bin を作り、downloadable_policies/kxrl2s-xx/ に manifest.json と置いて push",
    "ロボットの機種はスマホの「機種を確認・変更する」かシリアルの robot kxrl2s-xx で切り替え（NVS に保存・再起動後に有効）",
  ], 0.75, 1.8, 5.9, 4.9, 13);
  card(s, 7.1, 1.2, 5.7, 2.75, "EEF6F1");
  txt(s, "配布中の方策 omni-v1（.bin を読み戻して MuJoCo で評価）", 7.3, 1.3, 5.3, 0.34, { fontSize: 12.5, bold: true, color: HEX.accent3 });
  table(s, [
    ["方向（指令 0.24）", "結果"],
    ["前進 / 後退", "0.18 / −0.19 m/s"],
    ["左 / 右", "0.23 / −0.21 m/s"],
    ["旋回 左 / 右", "0.23 / −0.23 rad/s"],
    ["転倒", "なし（16 台・自己衝突あり）"],
  ], 7.3, 1.75, 5.3, [2.4, 2.9], { fs: 11.5 });
  card(s, 7.1, 4.1, 5.7, 2.75, "FBEDEC");
  txt(s, "確認済み / 実機で未確認", 7.3, 4.2, 5.3, 0.34, { fontSize: 12.5, bold: true, color: HEX.accent5 });
  bullets(s, [
    "済: ロボット・ブリッジ（AtomS3 / Echo）のビルド、pc_policy.py と擬似ブリッジの往復（ONNX との差 0.0007 以内）、操縦ページのモック試験",
    "未: アップロード用バッファ 136 KB が起動時に確保できるか",
    "未: 28 サーボの読み書き＋PC 待ち（最大 12 ms）が 50 Hz に収まるか",
    "未: 実機でのペアリングと遅延",
  ], 7.3, 4.6, 5.3, 2.2, 11.5);
}

// ======================================================================
sectionSlide("注意とまとめ", "", "07");

{
  const s = content("はまりどころ（実機で確認されたもの）");
  const P = [
    ["ESP-NOW が届かない", "M5 が STA で AP に入っているとチャンネルがずれる → net! で消して AP モード（ch1）に"],
    ["MAC が合わない", "M5StickC の送信元は SoftAP MAC（ベース + 1）。robot_mac.h には +1 の値"],
    ["AtomS3 に書き込めない", "--no-stub を付ける（AtomS3 の USB）。M5StickC は逆に付けない（stub が必要）"],
    ["M5StickC のビルドが通らない", "platformio.ini の espressif32@6.13.0 を外さない（8.x だと cert_store などが通らない）"],
    ["IMU の値がおかしい", "M5Stack FIRE / GRAY の Port A に M5StickV を付けない（内蔵 IMU と同じバス）"],
    ["音声認識のボタンが動かない", "HTTPS（local-ip.sh）が必要 = インターネットにつながる Wi-Fi。AP なしモードでは不可"],
    ["M5StickV が固まった", "USB を抜き差ししても戻らないときは本体のリセットボタン"],
    ["候補ロボットの 3D が出ない", "importmap に STLLoader.js / ColladaLoader.js がなかった（urdf-loader が読む）。a015caf で 2 行足して修正済み → 書き込み直せば出る"],
  ];
  P.forEach((p, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 0.55 + col * 6.2, y = 1.25 + row * 1.4;
    card(s, x, y, 6.0, 1.25, i === 7 ? "FBEDEC" : "F4F6F9");
    txt(s, p[0], x + 0.2, y + 0.1, 5.6, 0.36, { fontSize: 14.5, bold: true, color: i === 7 ? HEX.accent5 : HEX.dk1 });
    txt(s, p[1], x + 0.2, y + 0.48, 5.6, 0.75, { fontSize: 12, color: HEX.dk2 });
  });
}

{
  const s = content("まとめと次の一歩");
  const S = [
    ["スマホで動かす", HEX.accent2, ["kxrms を M5StickC（kxrl2g は AtomS3）に書く", "QR → Wi-Fi → 操縦ページ", "スティック = 方策歩行、call motion = RCB-4 のモーション"]],
    ["PC で動かす", HEX.accent4, ["ATOM Echo と ESP-NOW でペアリング", "echo-kxrl4t.l / make-kxr-robot-from-hardware", "USB と同じ EusLisp がそのまま無線で"]],
    ["前もって確かめる", HEX.accent3, ["irtviewer でモーションの形", "MuJoCo でモーションと方策の物理的な動き", "倒れるモーションは実機では避ける・方策で"]],
  ];
  S.forEach((c, i) => {
    const x = 0.55 + i * 4.12;
    card(s, x, 1.3, 3.95, 2.75, "F4F6F9");
    pill(s, c[0], x + 0.25, 1.5, 3.45, c[1], { h: 0.45, fs: 15 });
    bullets(s, c[2], x + 0.25, 2.15, 3.5, 1.85, 13.5);
  });
  ["kxrl2g", "kxrl4t", "kxrl4d", "kxrl6", "kxra6g"].forEach((r, i) => {
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.55 + i * 2.47, y: 4.25, w: 2.3, h: 1.15, rectRadius: 0.08, fill: { color: "FFFFFF" }, line: { color: "D5DCE5" }, objectName: nm("thumb") });
    fit(s, `model_${r}.png`, 0.6 + i * 2.47, 4.28, 1.1, 1.09);
    txt(s, r, 1.7 + i * 2.47, 4.6, 1.1, 0.4, { fontSize: 13, bold: true, color: HEX.accent3 });
  });
  txt(s, "このスライドの素材の作り方", 0.55, 5.6, 12.2, 0.35, { fontSize: 14, bold: true });
  txt(s, "docs/kxr_wireless/tools: mock_robot.py（ファームウェアの HTML を取り出して /info・/c に答える模擬サーバ）+ shoot2.py（スマホ画面の撮影）、" +
    "mj_motion.py（RCB-4 モーション → MuJoCo）、run_irt.sh・rec_irt.l（irtviewer 動画）。方策の動画は walking-kxr-rl/tools/omni_eval.py（ina-24 GPU0 で作成）。",
    0.55, 5.98, 12.2, 0.9, { fontSize: 12, color: HEX.accent6 });
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  const sync = [process.env.HOME + "/.local/bin/pptx-video-sync", process.env.HOME + "/.claude/skills/pptx-video-sync/pptx-video-sync"].find((f) => fs.existsSync(f));
  if (sync) require("child_process").execFileSync(sync, [OUT], { stdio: "inherit" });
  console.log("wrote", OUT);
})();
