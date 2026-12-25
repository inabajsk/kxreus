#pragma once

#include <pgmspace.h>

/// Served instead of kWebPage while net::provisioning() is up: a phone that
/// just joined the robot's own setup AP (see net::provisionSsid(), named
/// from robotName() so several robots' AP names are never the same one) has
/// no other network to reach yet, so this is a plain form POSTing straight
/// to this same device rather than the joystick page.
///
/// Used to need no script at all -- a captive portal's browser is sometimes
/// a stripped one -- but a name to pick beats a name to remember and retype,
/// so this now calls net's own /scan on load and lets the operator tap a
/// nearby network instead. Typing one by hand still works exactly as before
/// (the SSID field is never read-only), for whatever a scan does not find --
/// a hidden network, or one just out of range for a phone in range of this
/// robot's own AP but not necessarily of the network it should join.
///
/// Picking a network this robot has a password remembered for (see
/// net::rememberNetwork(), applied automatically the first time a password
/// is typed for it) hides the password field rather than asking again --
/// leaving it blank on submit is what tells /save to use the saved one (see
/// handleSaveRequest's own comment). Typing a name that was not on the list
/// always asks for a password: this page has no way to know a hand-typed
/// name is one the robot already remembers without asking it, and asking
/// while typing on every keystroke would be worse than just showing the
/// field -- required by default there, with a checkbox for the one case
/// that is not a mistake (a genuinely open network typed by hand).
///
/// The password field is REQUIRED except for a known or an open network
/// (scan results say which -- see net.cpp's own WiFi.encryptionType() use):
/// a blank password submitted for anything else once already tried joining
/// a real network with no password at all and failed silently, over and
/// over, with nothing on this page saying why. Leaving it required for
/// everything but those two cases is what stops that happening quietly a
/// second time.
const char kProvisionPage[] PROGMEM = R"HTML(<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>robot wifi setup</title>
<style>
  body { margin:0; font:16px/1.4 -apple-system,system-ui,sans-serif;
         background:#111; color:#eee; padding:20px; box-sizing:border-box; }
  h1 { font-size:18px; }
  label { display:block; margin-top:14px; font-size:14px; color:#9aa; }
  input { width:100%; box-sizing:border-box; font-size:16px; padding:10px;
          border-radius:8px; border:1px solid #444; background:#1b1b1b;
          color:#eee; margin-top:4px; }
  button { margin-top:20px; width:100%; font:600 16px/1 inherit; padding:14px 0;
           border:0; border-radius:12px; background:#1e5b32; color:#eee; }
  .alt { background:#2b2f36; margin-top:32px; }
  hr { border:0; border-top:1px solid #333; margin:28px 0 0; }
  .or { text-align:center; color:#666; font-size:13px; margin:10px 0 0; }
  #scanStatus { font-size:13px; color:#9aa; margin-top:14px; }
  #netList { margin-top:8px; max-height:220px; overflow-y:auto;
             display:flex; flex-direction:column; gap:6px; }
  .netrow { margin:0; width:100%; text-align:left; font:14px/1.3 inherit;
            padding:10px 12px; border-radius:8px; border:1px solid #333;
            background:#1b1b1b; color:#eee; }
  .netrow[aria-pressed="true"] { outline:2px solid #48b57e; }
  .netrow .sub { display:block; font-size:12px; color:#789; margin-top:2px; }
  #rescan { margin-top:10px; width:100%; font:14px/1 inherit; padding:10px 0;
            border:0; border-radius:10px; background:#2b2f36; color:#eee; }
  #passNote { font-size:13px; color:#9aa; margin-top:14px; }
  /* Deliberately no `display` here, unlike most of this page's rules: an ID
     or class rule that set one would outrank [hidden]'s own display:none at
     the same element (higher specificity), silently undoing openLabel.hidden
     in the script below. Left to the plain `label` rule above instead. */
  .checkrow { font-size:13px; color:#9aa; }
  .checkrow input { width:auto; margin:0 6px 0 0; vertical-align:middle; }
</style></head><body>
<h1>Wi-Fi for this robot</h1>
<p>Join the network you want the robot to use here. It will drop its own
setup access point (the one this phone is joined to right now) as soon as
you submit.</p>
<form method="POST" action="/save" id="wifiForm">
  <label>Network name (SSID)<input name="ssid" id="ssid" autocapitalize="off"
    autocorrect="off" required placeholder="pick one below, or type it here"></label>
  <div id="scanStatus">scanning for nearby networks…</div>
  <div id="netList"></div>
  <button type="button" id="rescan">Rescan</button>
  <label id="passLabel">Password<input name="pass" id="pass" type="password"></label>
  <label id="openLabel" class="checkrow" hidden>
    <input type="checkbox" id="openCheck"> This network has no password
  </label>
  <p id="passNote" hidden>This robot already has a password saved for this
    network -- leave this blank to use it, or type a new one to replace it.</p>
  <button type="submit">Save and connect</button>
</form>
<hr><p class="or">-- or --</p>
<p>No Wi-Fi where this robot is going? Stay joined to this same access point
and control the robot straight over it -- no network needed.</p>
<form method="POST" action="/ap">
  <button class="alt" type="submit">No Wi-Fi here, use this AP</button>
</form>
<script>
const ssidInput = document.getElementById('ssid');
const passInput = document.getElementById('pass');
const passLabel = document.getElementById('passLabel');
const passNote = document.getElementById('passNote');
const openLabel = document.getElementById('openLabel');
const openCheck = document.getElementById('openCheck');
const netList = document.getElementById('netList');
const scanStatus = document.getElementById('scanStatus');

function selectNetwork(ssid, known, open, row) {
  ssidInput.value = ssid;
  passInput.value = '';
  for (const r of netList.querySelectorAll('.netrow')) {
    r.setAttribute('aria-pressed', r === row ? 'true' : 'false');
  }
  // known networks still show the password field's LABEL text via passNote,
  // but the field itself is only hidden, not removed -- typing in it still
  // overrides the saved password (see this file's own top comment).
  passNote.hidden = !known;
  passLabel.hidden = known;
  // The scan already knows whether this one is open, so the manual
  // "no password" checkbox (see below) would only be redundant here --
  // hidden rather than shown unchecked, which would look like this
  // network needed a password when open already says it does not.
  openLabel.hidden = true;
  openCheck.checked = false;
  // A blank password is only ever right for a KNOWN network (the device
  // fills in what it already has) or an OPEN one (there is nothing to
  // fill in). Anything else -- a network this device has never joined
  // before, picked from this very list -- submitting blank just tried an
  // empty password against a real one once already: the browser now
  // refuses to send the form at all until something is typed.
  passInput.required = !known && !open;
}

// Typing a name the list did not offer -- or editing one that was picked --
// always means "ask for a password": this page has no scan entry for a
// hand-typed name, so it cannot know it is open or already remembered.
// Required by default (most networks need one); the checkbox below is the
// escape hatch for the genuinely open one, since there is no scan data here
// to tell that apart from someone who just forgot to type it.
ssidInput.addEventListener('input', () => {
  for (const r of netList.querySelectorAll('.netrow')) {
    r.setAttribute('aria-pressed', 'false');
  }
  passNote.hidden = true;
  passLabel.hidden = false;
  openLabel.hidden = false;
  passInput.required = !openCheck.checked;
});
openCheck.addEventListener('change', () => {
  passInput.required = !openCheck.checked;
  if (openCheck.checked) passInput.value = '';
});

async function scan() {
  scanStatus.textContent = 'scanning for nearby networks…';
  netList.innerHTML = '';
  try {
    const r = await fetch('/scan', {cache: 'no-store'});
    const data = await r.json();
    const nets = Array.isArray(data.networks) ? data.networks : [];
    if (nets.length === 0) {
      scanStatus.textContent = 'no networks found nearby -- type the name below';
      return;
    }
    scanStatus.textContent = 'tap a network, or type its name below:';
    for (const n of nets) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'netrow';
      row.setAttribute('aria-pressed', 'false');
      const sub = document.createElement('span');
      sub.className = 'sub';
      sub.textContent = `${n.rssi} dBm`
        + (n.known ? ' · password saved' : n.open ? ' · open' : '');
      row.textContent = n.ssid + ' ';
      row.appendChild(sub);
      row.addEventListener('click', () => selectNetwork(n.ssid, n.known, n.open, row));
      netList.appendChild(row);
    }
  } catch (e) {
    scanStatus.textContent = 'scan failed -- type the network name below';
  }
}
document.getElementById('rescan').addEventListener('click', scan);
scan();
</script>
</body></html>)HTML";

/// The page a phone gets when it scans the QR code on the LCD.
///
/// In PROGMEM, so it costs flash and not the ~30 KiB of heap that is all the
/// Wi-Fi stack leaves. Self-contained for the same reason a QR code is used
/// at all: the phone has just joined a robot's own network (or its setup AP)
/// and may have no route to the internet, so nothing here may be fetched
/// from one -- no framework, no font, no icon, and net::handleInfoRequest()
/// (the one fetch this page does make) is answered by the same device.
///
/// This is the SAME bytes on every robot this firmware runs on -- kxrl4d,
/// kxrl4t, kxrl2g, kxrl6, whichever else joins the family later. Nothing
/// robot-specific is baked in; the one GET to /info on load is what makes
/// that true, carrying the trained command band (a robot that cannot turn
/// simply reports wzMax 0 and the stick's left-right axis goes along for
/// the ride unused), the actor names, and the onboard motions worth
/// offering (see policy::motion()). Get that one fetch wrong and the
/// symptom is a page that looks fine and sends nonsense -- see loadInfo().
///
/// The control is an analogue stick rather than a row of buttons, because the
/// command is two continuous numbers and buttons can only send their corners.
/// Pointer events carry a finger and a mouse identically, so the same page is
/// the phone client and the PC client.
///
/// It speaks the same 9 byte command frame as everything else, hex-encoded in
/// a GET so the device needs no JSON parser and no request body: the whole
/// server is a string comparison and a hex decode.
const char kWebPage[] PROGMEM = R"HTML(<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>robot</title>
<!-- "Add to Home Screen" support -- an operator whose phone switches away
     to another app has no tab/history entry to come back to (this page's
     own host is a bare local IP or a per-robot .local name, not something
     worth typing again), so the fix is a home-screen icon that reopens
     straight to this page without going through the browser at all.
     /manifest.json (Android/Chrome's own route to that) is generated
     fresh per request by net.cpp's buildManifestJson() -- see that
     function's own comment -- so its name/short_name already say which
     robot this is without any JS patch-up needed here. iOS Safari does
     not read that manifest for its OWN "Add to Home Screen" (older
     versions did not, and this cannot assume the phone's iOS version),
     so the apple-* meta tags below carry the same intent for it; unlike
     the manifest, THEIR content cannot come from the server without
     templating this whole PROGMEM string per robot (which the file's own
     top comment explains this page deliberately never does), so id=
     "appTitle" lets loadInfo() patch just this one attribute once
     info.robot is known -- same as it already does for document.title. -->
<link rel="manifest" href="/manifest.json">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="kxr5s" id="appTitle">
<meta name="theme-color" content="#111111">
<style>
  :root { color-scheme: dark; }
  html,body { height:100%; }
  body { margin:0; font:15px/1.4 -apple-system,system-ui,sans-serif;
         background:#111; color:#eee; -webkit-user-select:none; user-select:none;
         touch-action:none; overscroll-behavior:none;
         display:flex; flex-direction:column; }
  header { padding:10px 14px; background:#1b1b1b; flex:0 0 auto; }
  h1 { font-size:15px; margin:0; font-weight:600; }
  #state { font-size:13px; color:#9aa; margin-top:2px; }
  /* stickwrap is the ONLY thing allowed to shrink: min-height:0 overrides a
     flex item's default (content size), which is what let a fixed-size
     canvas push .modes off the bottom of a short viewport (a phone in
     landscape, or one whose on-screen chrome eats more height than usual)
     instead of getting smaller itself. See sizeStick(), which then sizes
     the canvas to whatever room this box actually has left. */
  /* The stick and the attitude indicator side by side, per request -- the
     stick can be small, so #viz splits the room evenly and sizeStick()
     (JS) fits the canvas to whatever half it lands in. */
  #viz { flex:1 1 auto; min-height:0; display:flex; flex-direction:row; }
  #latBtn:disabled { opacity:0.35; }
  #stickwrap { flex:1 1 50%; min-height:0; overflow:hidden;
               display:flex; align-items:center; justify-content:center; }
  #stick { touch-action:none; }
  #attwrap { flex:1 1 50%; min-height:0; overflow:hidden;
             display:flex; flex-direction:column; align-items:center;
             justify-content:center; gap:8px; }
  /* A flat rectangle plus a thin top face folded back with rotateX(90deg)
     is enough perspective to read as a tilting box, not a photoreal robot --
     that reads fine at a glance and costs nothing to load. */
  #tiltwrap { perspective: 340px; }
  #tiltbox { position:relative; width:72px; height:96px;
             transform-style:preserve-3d; transition:transform 120ms linear; }
  .tb-front { position:absolute; inset:0; border-radius:10px;
              background:#2b6f4a; border:2px solid #48b57e; }
  .tb-top { position:absolute; left:2px; right:2px; top:-13px; height:13px;
            background:#1f5238; border-radius:7px 7px 0 0;
            transform-origin:bottom; transform:rotateX(90deg); }
  #atttext { font-size:12px; color:#9aa; }
  #attraw { font-size:11px; color:#678; font-variant-numeric:tabular-nums; }
  /* One row of six, not a 3x2 grid: the taller 3x2 block used to push
     #viz (the stick + IMU square) short enough on real phone screens
     that the IMU square went fully off-screen and the stick circle lost
     room to be dragged in. A single thin row gives #viz (flex:1 1 auto,
     see its own comment) that height back. */
  .modes { display:grid; grid-template-columns:repeat(6,1fr); gap:5px;
           padding:10px 10px 6px; max-width:460px; margin:0 auto; width:100%;
           box-sizing:border-box; flex:0 0 auto; }
  button { font:600 16px/1 inherit; padding:20px 0; border:0; border-radius:12px;
           background:#2b2f36; color:#eee; }
  button:active { filter:brightness(1.4); }
  button[aria-pressed="true"] { outline:2px solid #eee; }
  /* Overrides the general button rule above -- see .modes's own comment.
     11px is small but still legible, and the only word that comes close
     to this column's own width ("attitude") still fits on one line at
     it. */
  .modes button { padding:8px 0; font-size:11px; border-radius:8px; }
  .run { background:#1e5b32; } .hold { background:#6b5a10; }
  .free { background:#6b2020; }
  .rise { background:#1e4a6b; } .sit { background:#4a2b6b; }
  .motions { display:flex; gap:8px; padding:0 14px 14px; max-width:460px;
             margin:0 auto; width:100%; box-sizing:border-box; flex:0 0 auto; }
  #motionSel { flex:1 1 auto; font-size:14px; padding:0 10px; border-radius:8px;
               border:1px solid #444; background:#1b1b1b; color:#eee; }
  #motionGo { flex:0 0 auto; padding:10px 18px; background:#5a3d0e; }
  .voicesec { display:flex; gap:8px; padding:0 14px 8px; max-width:460px;
              margin:0 auto; width:100%; box-sizing:border-box; flex:0 0 auto;
              align-items:center; }
  #voiceBtn { flex:0 0 auto; padding:10px 18px; background:#5a2b5a; }
  #voiceBtn[aria-pressed="true"] { background:#8a3f8a; }
  #voiceBtn:disabled { background:#2b2f36; color:#678; }
  #voiceStatus { flex:1 1 auto; min-width:0; font-size:12px; color:#9aa;
                 word-break:break-word; }
  #voiceText { flex:1 1 auto; min-width:0; font-size:13px; padding:8px 10px;
               border-radius:8px; border:1px solid #444; background:#1b1b1b;
               color:#eee; }
  #voiceGo { flex:0 0 auto; padding:8px 14px; font-size:13px;
             background:#5a2b5a; }
  /* Interim (not-yet-final) recognition text -- greyed, same distinction
     the reference firmware's own LCD makes between still-listening and
     committed text. */
  #voiceStatus.interim { color:#678; font-style:italic; }
  .m5vsec { padding:0 14px 8px; max-width:460px; margin:0 auto; width:100%;
            box-sizing:border-box; flex:0 0 auto;
            display:flex; align-items:baseline; gap:10px; }
  /* Fixed to exactly one line, no matter how much (or little) detection
     data is behind it -- see describeM5StickV()'s own comment. Wrapping
     used to grow this row's own height with whatever the M5StickV last
     saw, which pushed the logsec row (and its wifi-setup/save buttons)
     down and up under the operator's thumb as detections came and went. */
  #m5vStatus { font-size:11px; color:#678; font-variant-numeric:tabular-nums;
               white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
               flex:1 1 auto; min-width:0; }
  #m5vLink { flex:0 0 auto; font-size:11px; color:#7ab8ff; text-decoration:none; }
  /* A plain, static link to /robots -- no fetch, no JS, no count. This
     page (the one loaded constantly just to drive the robot) must never
     touch the RCB-4's own UART on its own, even once, even behind a
     gate that skips the actual read -- see net.cpp's own
     buildCandidatesJson() comment for the incident that made this rule
     absolute rather than "probably fine". Checking candidates at all is
     /robots's own deliberate action now, reached by tapping this. */
  .robotsec { display:flex; align-items:center; gap:8px; padding:0 14px 8px;
              max-width:460px; margin:0 auto; width:100%;
              box-sizing:border-box; flex:0 0 auto; }
  #robotPickerHead { font-size:12px; color:#9aa; flex:1 1 auto; min-width:0; }
  #robotPickerGo { flex:0 0 auto; padding:8px 14px; font-size:13px;
                   background:#2b4a2b; color:#eee; text-decoration:none;
                   border-radius:8px; white-space:nowrap; }
  .policysec { display:flex; gap:8px; padding:0 14px 8px; max-width:460px;
               margin:0 auto; width:100%; box-sizing:border-box; flex:0 0 auto; }
  #actorSel { flex:1 1 auto; font-size:14px; padding:0 10px; border-radius:8px;
              border:1px solid #444; background:#1b1b1b; color:#eee; }
  #actorGo { flex:0 0 auto; padding:10px 14px; background:#2b4a2b; }
  #policyFile { flex:1 1 auto; padding:10px 10px; background:#2b2f36;
                font-size:13px; min-width:0; }
  #policyName { flex:1 1 auto; font-size:13px; padding:0 10px; min-width:0;
                border-radius:8px; border:1px solid #444;
                background:#1b1b1b; color:#eee; }
  #policyGo { flex:0 0 auto; padding:10px 14px; background:#5a3d0e; }
  #savedSel { flex:1 1 auto; font-size:14px; padding:0 10px; border-radius:8px;
              border:1px solid #444; background:#1b1b1b; color:#eee; min-width:0; }
  #savedGo { flex:0 0 auto; padding:10px 14px; background:#2b4a2b; }
  #savedDel { flex:0 0 auto; padding:10px 14px; background:#5a1e1e; }
  #downloadSel { flex:1 1 auto; font-size:14px; padding:0 10px; border-radius:8px;
                 border:1px solid #444; background:#1b1b1b; color:#eee; }
  #downloadGo { flex:0 0 auto; padding:10px 14px; background:#0e4a5a; }
  #policyStatus { padding:0 14px 8px; max-width:460px; margin:0 auto; width:100%;
                  box-sizing:border-box; flex:0 0 auto; font-size:11px;
                  color:#678; font-variant-numeric:tabular-nums; }
  .logsec { padding:0 14px 14px; max-width:460px; margin:0 auto; width:100%;
            box-sizing:border-box; flex:0 0 auto; }
  #logStatus { font-size:11px; color:#678; margin-bottom:6px;
               font-variant-numeric:tabular-nums; }
  .logrow { display:flex; gap:8px; }
  #logServer { flex:1 1 auto; font-size:13px; padding:8px 10px; border-radius:8px;
               border:1px solid #444; background:#1b1b1b; color:#eee; }
  #logServerSave, #wifiSetup { flex:0 0 auto; padding:8px 14px; font-size:13px;
                   background:#2b2f36; }
  /* Pinned to the VIEWPORT, not to the flex column above -- so it stays
     reachable even if that layout is ever wrong again, which is exactly the
     failure this page had once already: the stick rendered oversized, the
     mode buttons scrolled out of reach, and the only way back to "hold" was
     to power the robot off. */
  #estop { position:fixed; top:10px; right:10px; z-index:1000;
           width:76px; height:76px; border-radius:50%; padding:0;
           background:#8a1f1f; color:#fff; font:700 15px/1 inherit;
           box-shadow:0 2px 10px rgba(0,0,0,.6); }
</style></head><body>
<header>
  <h1 id="title">robot</h1>
  <div id="state">connecting…</div>
</header>
<button id="estop">HOLD</button>
<div id="viz">
  <div id="stickwrap"><canvas id="stick" width="280" height="280"></canvas></div>
  <div id="attwrap">
    <div id="tiltwrap"><div id="tiltbox">
      <div class="tb-top"></div>
      <div class="tb-front"></div>
    </div></div>
    <div id="atttext">roll -- pitch --</div>
    <div id="attraw">g --</div>
  </div>
</div>
<div class="modes">
  <button class="run"  data-mode="1">run</button>
  <button class="hold" data-mode="2">hold</button>
  <button class="free" data-mode="0">free</button>
  <button class="rise" data-mode="3">rise</button>
  <button class="sit"  data-mode="4">sit</button>
  <button id="imu">attitude</button>
  <button id="latBtn" title="stick left-right: turn or side-step (omni policies only)">左右: 旋回</button>
</div>
<div class="motions">
  <select id="motionSel"></select>
  <button id="motionGo">call motion</button>
</div>
<div class="voicesec">
  <button id="voiceBtn">🎤 話す</button>
  <div id="voiceStatus">--</div>
</div>
<div class="voicesec">
  <input id="voiceText" type="text" autocapitalize="off" autocorrect="off"
    placeholder="5番 (キーボードのマイクでも入力可)">
  <button id="voiceGo">実行</button>
</div>
<div class="m5vsec">
  <div id="m5vStatus">M5StickV: --</div>
  <a id="m5vLink" href="/m5v">settings &rarr;</a>
</div>
<div class="robotsec">
  <div id="robotPickerHead">このロボットの機種を確認・変更する</div>
  <a id="robotPickerGo" href="/robots">候補を見る &rarr;</a>
</div>
<div class="policysec">
  <select id="actorSel"></select>
  <button id="actorGo">run</button>
</div>
<div class="policysec">
  <input id="policyFile" type="file" accept=".bin,application/octet-stream">
  <input id="policyName" type="text" autocapitalize="off" autocorrect="off"
    placeholder="save as (optional)" maxlength="16">
  <button id="policyGo">upload</button>
</div>
<div class="policysec">
  <select id="savedSel"><option>(no saved policies)</option></select>
  <button id="savedGo">load</button>
  <button id="savedDel">delete</button>
</div>
<div class="policysec">
  <select id="downloadSel"><option>(loading list…)</option></select>
  <button id="downloadGo">fetch</button>
</div>
<div id="policyStatus">policy: --</div>
<div class="logsec">
  <div id="logStatus">log: --</div>
  <div class="logrow">
    <input id="logServer" placeholder="log server host:port, e.g. 192.168.1.23:8787"
      autocapitalize="off" autocorrect="off">
    <button id="logServerSave">save</button>
    <button id="wifiSetup">Wi-Fi setup</button>
  </div>
</div>
<script>
// This page is the same PROGMEM bytes on every robot this firmware runs on
// (see the file's own top comment) -- everything that differs between them
// (the trained command band, which turns into a hard clamp on the device
// regardless of what this sends; the named onboard motions; the name in the
// header) is fetched once from /info rather than baked in here. Filled in
// by loadInfo(), called once at the bottom of this script; VX_MAX starts
// at 0 so nothing reaches for the stick before real numbers have arrived.
let VX_MAX = 0, VX_MIN = 0, WZ_MAX = 0;
// Omnidirectional band (see net.cpp's buildInfoJson()): used instead of
// the compiled walk actor's forward-only band while the running actor is
// the upload slot AND what is in it is an omni policy (UPLOADED_OMNI).
// Then the stick is: up/down = forward/back (vx), left/right = turn (wz)
// or side-step (vy), switched by #latBtn (LATERAL).
let OMNI_V = 0, OMNI_W = 0, UPLOADED_OMNI = false, CUR_ACTOR = -1;
let LATERAL = false;
function omniActive() {
  return UPLOADED_OMNI && CUR_ACTOR >= 0 && ACTORS[CUR_ACTOR] === 'uploaded';
}
// Below this the stick counts as centred and sends 0 -- which the device
// still turns into VX_MIN, not a stop (that policy is never trained to
// stand still while running; see /info's own vxMin).
const DEAD = 0.12;

// 2 (HOLD), not 0 (FREE): tick() below starts firing at 10 Hz as soon as
// this script runs, and every one of those ticks is a real command frame --
// there is no "just checking in, no request" value in this protocol (see
// frame()). A page load or reload (this happens on EVERY one -- switching
// Wi-Fi networks and reopening the page, a phone waking from sleep, the
// Wi-Fi-setup button's own reload) used to open with FREE, which drops the
// servos on whatever pose the robot was already in the instant that first
// frame lands, with nobody having asked for that. HOLD ramps to and holds
// the home stance instead -- unrequested too, but recoverable, where FREE
// is not.
let mode = 2, vx = 0, vy = 0, wz = 0, useImu = false;
// Which RCB-4 onboard motion-table slot "call motion" asks for -- carried in
// the host frame's vx field when mode is 5 (Request::MOTION), a velocity
// having no meaning there. Populated from /info's own motions list, which
// is this robot's real Heart to Heart project (see
// tools/motions_from_h4p.py), not a generic 0-119 list -- most of the 120
// slots are factory-empty and calling one is pointless at best.
let motionNumber = 0;
// [number, name] pairs, same list motionSel's own <option>s come from --
// see loadInfo() and voiceBtn's own handler, which checks a spoken number
// against this before treating it as a real command.
let MOTIONS = [];
// Filled in by loadInfo(); the field-log module below needs it before that
// first fetch resolves, so records logged in the meantime say "unknown"
// (see FieldLog.record()) rather than silently mislabelling themselves.
let ROBOT = 'unknown';
// The real servo ids, in the same fixed order every tick's own "pulse" and
// "target" arrays line up with (see net::setServoIds()) -- filled in by
// loadInfo() alongside ROBOT, and logged once per FieldLog record (see its
// own comment on why: a record is meant to stand on its own later, without
// also having to ask this robot what its own servo layout was).
let SERVO_IDS = [];

const cv = document.getElementById('stick');
const ctx = cv.getContext('2d');
// Mutable, not const: sizeStick() below recomputes these to whatever
// #stickwrap actually has room for, which is what stops the stick from
// forcing the mode buttons off the bottom of a short or landscape screen --
// the failure this page had once already (see #estop's own comment).
let R = cv.width / 2, KNOB = 34, REACH = R - KNOB - 6;
let kx = 0, ky = 0, dragging = null;

function sizeStick() {
  const wrap = document.getElementById('stickwrap');
  // Floor at 120: a stick smaller than that is not worth having, and a wrap
  // that briefly reports 0 (mid-layout) must not zero the canvas out.
  const size = Math.max(120, Math.min(320, wrap.clientWidth, wrap.clientHeight));
  cv.width = size; cv.height = size;
  R = size / 2;
  KNOB = Math.max(18, Math.round(size * 0.12));
  REACH = R - KNOB - 6;
  draw();
}

function draw() {
  ctx.clearRect(0, 0, cv.width, cv.height);
  // The ring the knob travels in, and a crosshair for the two axes. No
  // dead-zone circle: at DEAD it would have a radius of twelve pixels and sit
  // entirely underneath a knob of thirty-four, so it drew nothing anyone
  // could see.
  ctx.strokeStyle = '#2b2f36'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(R, R, REACH, 0, 7); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(R - REACH, R); ctx.lineTo(R + REACH, R);
  ctx.moveTo(R, R - REACH); ctx.lineTo(R, R + REACH); ctx.stroke();
  ctx.fillStyle = dragging !== null ? '#4a7fd0' : '#39404a';
  ctx.beginPath(); ctx.arc(R + kx, R + ky, KNOB, 0, 7); ctx.fill();
}

function setFromKnob() {
  const nx = kx / REACH, ny = ky / REACH;   // -1..1, y down
  const mag = Math.hypot(nx, ny);
  if (mag < DEAD) {
    vx = 0; vy = 0; wz = 0;
  } else if (omniActive()) {
    // Omni policy: trained on the whole box, backward and standing still
    // included, so the stick maps straight onto it (the device clamps to
    // the same band again).
    vx = -ny * OMNI_V;
    if (LATERAL) { vy = -nx * OMNI_V; wz = 0; }
    else { vy = 0; wz = -nx * OMNI_W; }
  } else {
    vy = 0;
    // Up is forward; pulling the stick down still only asks for forward
    // speed (there is no reverse on any of these robots' walk policies),
    // scaled from the dead zone's edge up to VX_MAX so the stick's range is
    // not mostly dead air.
    const fwd = Math.max(0, -ny);
    vx = VX_MIN + fwd * (VX_MAX - VX_MIN);
    // Left-right only means anything on a robot whose walk policy was
    // trained to turn at all (WZ_MAX > 0, from /info) -- kxrl4d's was not,
    // and sending it a nonzero wz would do nothing anyway (the device
    // clamps to +-WZ_MAX itself), but a stick axis that visibly does
    // nothing is worse than one that was never drawn as live.
    wz = WZ_MAX > 0 ? -nx * WZ_MAX : 0;
  }
  draw();
}

function moveKnob(ev) {
  const r = cv.getBoundingClientRect();
  let dx = ev.clientX - r.left - R, dy = ev.clientY - r.top - R;
  const mag = Math.hypot(dx, dy);
  if (mag > REACH) { dx *= REACH / mag; dy *= REACH / mag; }
  kx = dx; ky = dy;
  setFromKnob();
}

cv.addEventListener('pointerdown', ev => {
  ev.preventDefault();
  dragging = ev.pointerId;
  cv.setPointerCapture(ev.pointerId);
  // Touching the stick is asking to move, so it also starts the policy.
  mode = 1;
  moveKnob(ev);
});
cv.addEventListener('pointermove', ev => {
  if (dragging === ev.pointerId) moveKnob(ev);
});
for (const ev of ['pointerup', 'pointercancel']) {
  cv.addEventListener(ev, e => {
    if (dragging !== e.pointerId) return;
    dragging = null;
    // Spring to centre. A stick that stays where it was left is a robot that
    // keeps walking after the finger is gone.
    kx = 0; ky = 0;
    setFromKnob();
  });
}

for (const b of document.querySelectorAll('button[data-mode]')) {
  b.addEventListener('click', () => {
    mode = +b.dataset.mode;
    if (mode !== 1) { kx = 0; ky = 0; setFromKnob(); }
    // rise and sit fire once per ask on the device, so the stick returning
    // to run is what lets them be asked again.
    if (mode === 3 || mode === 4) setTimeout(() => { mode = 1; }, 400);
  });
}
document.getElementById('imu').addEventListener('click', () => {
  useImu = !useImu;
  document.getElementById('imu').textContent =
    useImu ? 'attitude: IMU' : 'attitude: fixed';
});
document.getElementById('imu').textContent = 'attitude: fixed';

const motionSel = document.getElementById('motionSel');
const actorSel = document.getElementById('actorSel');
const savedSel = document.getElementById('savedSel');
let SAVED = [];  // filled by loadInfo() -- flash-persisted checkpoints for
                 // THIS robot (see policy.h's own saveUploaded() comment).

function fillSavedSelect() {
  savedSel.innerHTML = '';
  if (SAVED.length === 0) {
    const opt = document.createElement('option');
    opt.textContent = '(no saved policies)';
    savedSel.appendChild(opt);
    return;
  }
  SAVED.forEach((name, i) => {
    const opt = document.createElement('option');
    opt.value = i;
    opt.textContent = name;
    savedSel.appendChild(opt);
  });
}

// ACTORS (populated by loadInfo(), below) grows by one, "uploaded", the
// first time a policy upload succeeds -- see policy::finishUpload()'s own
// comment. Rebuilt from scratch each time rather than diffed: cheap, and
// simpler than tracking whether the one new option is already there.
function fillActorSelect() {
  actorSel.innerHTML = '';
  ACTORS.forEach((name, i) => {
    const opt = document.createElement('option');
    opt.value = i;
    opt.textContent = `${i}: ${name}`;
    actorSel.appendChild(opt);
  });
}

// The one thing this page needs from the device beyond the 10 Hz telemetry
// tick: static per-robot facts that would otherwise have to be a different
// copy of this whole file per robot (see the file's own top comment). Only
// fetched once, on load -- none of this changes while the page is open.
async function loadInfo() {
  try {
    const r = await fetch('/info', {cache: 'no-store'});
    const info = await r.json();
    document.title = info.robot;
    document.getElementById('title').textContent = info.robot;
    // See the <head>'s own comment on appTitle: this is iOS Safari's
    // equivalent of /manifest.json's server-generated name, patched here
    // since that meta tag's content cannot come from the server without
    // templating this whole PROGMEM string per robot.
    document.getElementById('appTitle').setAttribute('content', info.robot);
    ROBOT = info.robot;
    SERVO_IDS = info.servoIds;
    VX_MIN = info.vxMin; VX_MAX = info.vxMax; WZ_MAX = info.wzMax;
    OMNI_V = info.omniV || 0; OMNI_W = info.omniW || 0;
    UPLOADED_OMNI = !!info.uploadedOmni;
    ACTORS = info.actors;
    fillActorSelect();
    SAVED = info.saved;
    fillSavedSelect();
    savedSel.title = `flash free: ${info.savedFreeKB} KB`;
    MOTIONS = info.motions;  // [number, name] pairs -- see voiceBtn's own
                              // handler, which validates a spoken number
                              // against this same list before acting on it.
    for (const [num, name] of info.motions) {
      const opt = document.createElement('option');
      opt.value = num;
      opt.textContent = `${num}: ${name}`;
      motionSel.appendChild(opt);
    }
    if (info.motions.length > 0) motionNumber = info.motions[0][0];
  } catch (e) {
    // tick() already reports "no answer from the robot" on the same
    // failure, ten times a second -- nothing more to say here, and the
    // stick simply stays inert (VX_MAX at its startup 0) until a retry
    // works instead of sending a command built from half-loaded numbers.
    setTimeout(loadInfo, 2000);
  }
}
document.getElementById('latBtn').addEventListener('click', () => {
  LATERAL = !LATERAL;
  document.getElementById('latBtn').textContent =
      LATERAL ? '左右: 横移動' : '左右: 旋回';
  setFromKnob();
});
loadInfo();

// Deliberately NOTHING here fetches /candidates: this page is loaded
// constantly just to drive the robot, and it must never touch the RCB-4's
// own UART on its own, even once, even behind a gate that skips the
// actual read when it is unsafe -- see net.cpp's own buildCandidatesJson()
// comment for the incident that made this rule absolute rather than
// "probably fine". The .robotsec link above is a plain, static <a> to
// /robots; checking candidates at all is that page's own deliberate
// action, never this one's.

// "run": ask PolicyMode to switch to whichever actor the select above is
// on. Handed off, not applied here -- see net::requestActorSelect()'s own
// comment -- so this only ever fails on the network, never on whether the
// device happens to be free to act on it right now (see
// net::takeActorSelect()'s own comment on when it is simply dropped:
// stop the robot -- "free" or "hold" -- first).
document.getElementById('actorGo').addEventListener('click', async () => {
  const status = document.getElementById('policyStatus');
  try {
    const r = await fetch('/actor', {
      method: 'POST',
      headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      body: 'index=' + actorSel.value,
    });
    status.textContent = r.ok
        ? `policy: asked to run "${ACTORS[actorSel.value]}" -- stop first if it does not take`
        : 'policy: request failed';
  } catch (e) {
    status.textContent = 'policy: network error';
  }
});

// Shared by the file-picker upload below and the "downloadable policies"
// section right after it: POST /policy (multipart, streamed by net.cpp
// straight into policy::beginUpload()/appendUpload()/finishUpload()) is
// the one path that has actually proven reliable on real hardware. An
// earlier version of the download section instead had THIS DEVICE fetch
// the file itself, directly, over its own second HTTPS connection --
// reproduced on real hardware: that connection failing on its own
// ("connection refused") then left the HTTPS server answering nothing
// at all until the device was rebooted by hand, evidently unable to
// hold this server's own TLS state open at the same time as a second,
// unrelated one. Routing every source (a local file, or a blob this
// page fetched itself from elsewhere) through this SAME upload call
// keeps the robot's own HTTPS server completely out of it either way.
function uploadPolicyBlob(blob, doneMessage, name, omni) {
  const status = document.getElementById('policyStatus');
  const form = new FormData();
  form.append('file', blob, 'policy.bin');
  // Optional -- see net.cpp's own handlePolicyUploadComplete() comment:
  // a name saves this same upload to flash under it, letters/digits/-/_
  // only, up to 16 characters (policyName's own maxlength). Left off
  // entirely (rather than sent empty) for the "downloadable policies"
  // call site below, which has never asked for one.
  if (name) form.append('name', name);
  // Omni policies (walking-kxr-rl, manifest names omni-*): see
  // policy::setUploadedOmni() -- the .bin itself cannot say so.
  if (omni) form.append('omni', '1');
  const xhr = new XMLHttpRequest();
  xhr.open('POST', '/policy');
  xhr.upload.onprogress = (e) => {
    if (e.lengthComputable) {
      status.textContent =
          `policy: uploading ${Math.round(100 * e.loaded / e.total)}%`;
    }
  };
  xhr.onload = async () => {
    if (xhr.status === 200) {
      // Saving can fail without the upload itself failing (bad name,
      // full flash) -- see saveUploaded()'s own comment; the server
      // says so in the response body, worth showing alongside whatever
      // this call site's own message says.
      status.textContent = /^ok \(/.test(xhr.responseText)
          ? `${doneMessage} -- ${xhr.responseText}`
          : doneMessage;
      try {
        const r = await fetch('/info', {cache: 'no-store'});
        const info = await r.json();
        ACTORS = info.actors;
        fillActorSelect();
        SAVED = info.saved;
        fillSavedSelect();
        UPLOADED_OMNI = !!info.uploadedOmni;
      } catch (e) { /* the selects just keep their old options */ }
    } else {
      status.textContent = `policy: failed (${xhr.responseText || xhr.status})`;
    }
  };
  xhr.onerror = () => { status.textContent = 'policy: network error'; };
  xhr.send(form);
}

// "upload": a raw weights+biases file for THIS SAME actor's own network
// shape (see policy::beginUpload()'s own comment on the exact layout
// tools/export_policy.py must produce it in) -- not a different gait,
// just a different trained checkpoint of the one already running, to
// compare against.
document.getElementById('policyGo').addEventListener('click', () => {
  const input = document.getElementById('policyFile');
  if (!input.files.length) {
    document.getElementById('policyStatus').textContent = 'policy: pick a file first';
    return;
  }
  const name = document.getElementById('policyName').value.trim();
  uploadPolicyBlob(input.files[0],
      name ? `policy: uploaded and saved as "${name}"`
           : 'policy: uploaded -- pick "uploaded" above and run',
      name, /omni/i.test(input.files[0].name) || /omni/i.test(name));
});

// "load": read a flash-saved checkpoint back into the upload slot and
// ask to run it -- see policy::loadSaved()'s own comment. Same
// requestActorSelect() hand-off as "run" above, just via a different
// endpoint since the slot to select is not known client-side until the
// server has actually loaded it (always the last ACTORS entry once it
// has -- refreshed from /info below, same as an ordinary upload does).
document.getElementById('savedGo').addEventListener('click', async () => {
  const status = document.getElementById('policyStatus');
  if (SAVED.length === 0) {
    status.textContent = 'policy: no saved policies for this robot';
    return;
  }
  const name = SAVED[savedSel.value];
  try {
    const r = await fetch('/policy/load', {
      method: 'POST',
      headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      body: 'index=' + savedSel.value,
    });
    const text = await r.text();
    if (r.ok) {
      status.textContent = `policy: loaded "${name}" -- pick "uploaded" above and run`;
      const info = await (await fetch('/info', {cache: 'no-store'})).json();
      ACTORS = info.actors;
      fillActorSelect();
      UPLOADED_OMNI = !!info.uploadedOmni;
    } else {
      status.textContent = `policy: load failed (${text})`;
    }
  } catch (e) {
    status.textContent = 'policy: network error';
  }
});

// "delete": forget a flash-saved checkpoint. A copy "load" already put
// into the upload slot keeps running regardless -- see
// policy::deleteSaved()'s own comment.
document.getElementById('savedDel').addEventListener('click', async () => {
  const status = document.getElementById('policyStatus');
  if (SAVED.length === 0) {
    status.textContent = 'policy: no saved policies for this robot';
    return;
  }
  const name = SAVED[savedSel.value];
  try {
    const r = await fetch('/policy/delete', {
      method: 'POST',
      headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      body: 'index=' + savedSel.value,
    });
    if (r.ok) {
      status.textContent = `policy: deleted "${name}"`;
      const info = await (await fetch('/info', {cache: 'no-store'})).json();
      SAVED = info.saved;
      fillSavedSelect();
      savedSel.title = `flash free: ${info.savedFreeKB} KB`;
    } else {
      status.textContent = 'policy: delete failed';
    }
  } catch (e) {
    status.textContent = 'policy: network error';
  }
});

// Ready-made, already-quantized policies to compare against -- no PC,
// just this phone. Both the manifest and the ~103 KiB policy body are
// fetched by the PHONE's OWN browser (this repo is public; any browser
// reaches raw.githubusercontent.com, on whatever network the phone
// itself is on, regardless of which one the robot joined), then handed
// to uploadPolicyBlob() above -- the same call the file picker uses --
// so the robot's own HTTPS server is never involved. See
// uploadPolicyBlob()'s own comment for why not: an earlier version had
// the ROBOT fetch this itself, which broke its HTTPS server on real
// hardware. autoSyncLatestPolicy(), below, runs this same fetch+save
// automatically for the newest manifest entry, every time this page
// loads -- as close to "the robot keeps itself up to date" as this
// hardware's own HTTPS constraint allows, since it is the operator's
// own phone doing the actual fetch, not the robot polling on its own.
// kxr5s carries all five robots' own actors in one image (kxra6g's own
// slice is empty -- see lib/policy/policy.h's own RobotId comment), so
// unlike the single-robot tree this page was derived from, WHICH robot's
// own downloadable policies this unit should offer is a runtime fact --
// read from /info
// (buildInfoJson()'s own "robot" field, already fetched for the actor/
// motion lists below) rather than baked into this string. Points at each
// robot's own EXISTING published directory. Paths are relative to this
// repo's own m5stack/ -- kxrl4t/kxrl4d/kxrl6's own downloadable_policies
// live inside the M5StickC kxr5s tree (moved there, not duplicated, since
// the same three robots' data is identical regardless of which board
// fetches it) and kxrl2g's inside this same AtomS3 tree -- both moved out
// of the old per-robot single-firmware trees once kxr5s replaced them.
// kxrl2s tree: every variant's policies live in this tree's own
// downloadable_policies/<variant> (kxrl2s, kxrl2s-xx, ...).
const DOWNLOAD_DIRS = {};
let DOWNLOAD_BASE = null;
let DOWNLOADS = [];

async function loadDownloadList() {
  const sel = document.getElementById('downloadSel');
  try {
    const infoR = await fetch('/info', {cache: 'no-store'});
    const info = await infoR.json();
    const dir = DOWNLOAD_DIRS[info.robot] ||
        ('atoms3_m5stickv_kxrl2s/downloadable_policies/' + info.robot);
    DOWNLOAD_BASE =
        'https://raw.githubusercontent.com/inabajsk/kxreus/master/' +
        'm5stack/' + dir + '/';
    const r = await fetch(DOWNLOAD_BASE + 'manifest.json', {cache: 'no-store'});
    DOWNLOADS = await r.json();
    sel.innerHTML = '';
    for (const d of DOWNLOADS) {
      const opt = document.createElement('option');
      opt.value = d.file;
      opt.textContent = d.name;
      sel.appendChild(opt);
    }
    // manifest.json's own convention (see tools/publish_policy.py, or
    // however a manifest gets written): entry 0 is the newest -- the one
    // autoSyncLatestPolicy() below checks for, so publishing a new
    // checkpoint means PREPENDING it, not appending.
    autoSyncLatestPolicy();
  } catch (e) {
    sel.innerHTML = '<option>(list unavailable -- check this phone\'s own internet)</option>';
  }
}
loadDownloadList();

// Automatic half of "downloadable policies": on every page load (an
// operator opening this page IS the closest thing this hardware has to
// an unattended check -- see this section's own top comment on why the
// ROBOT cannot poll GitHub on its own), fetch+save the newest manifest
// entry under its own name, exactly as the manual "fetch" button below
// does, UNLESS a save of that exact name already exists (see policy.h's
// own savedName() -- names are unique per robot) -- so a checkpoint
// already synced once is never re-fetched, and an operator opening this
// page again later finds the robot already has the latest run
// available, without a single tap. Never SELECTS it
// (see uploadPolicyBlob()'s own comment thread on why loading is
// deliberate but selecting stays a separate, human act) -- this only
// makes sure it is not a re-upload away from being run.
async function autoSyncLatestPolicy() {
  if (DOWNLOADS.length === 0) return;
  const latest = DOWNLOADS[0];
  const status = document.getElementById('policyStatus');
  let already;
  try {
    const info = await (await fetch('/info', {cache: 'no-store'})).json();
    already = info.saved.includes(latest.name);
  } catch (e) {
    return;  // /info itself failing is tick()'s own thing to report
  }
  if (already) return;
  status.textContent = `policy: 新しいポリシー「${latest.name}」を自動取得中…`;
  try {
    const r = await fetch(DOWNLOAD_BASE + latest.file, {cache: 'no-store'});
    if (!r.ok) {
      status.textContent = `policy: 自動取得失敗 (GitHub側, ${r.status})`;
      return;
    }
    const blob = await r.blob();
    status.textContent = `policy: 「${latest.name}」をロボットに転送中…`;
    uploadPolicyBlob(
        blob,
        `policy: 「${latest.name}」を自動取得・保存しました -- 保存済み一覧から選んで実行`,
        latest.name, /^omni/i.test(latest.name));
  } catch (e) {
    status.textContent = 'policy: 自動取得エラー (この端末側)';
  }
}

document.getElementById('downloadGo').addEventListener('click', async () => {
  const sel = document.getElementById('downloadSel');
  const status = document.getElementById('policyStatus');
  const entry = DOWNLOADS.find((d) => d.file === sel.value);
  if (!entry) return;
  status.textContent = `policy: 「${entry.name}」をこの端末に取得中…`;
  try {
    const r = await fetch(DOWNLOAD_BASE + entry.file, {cache: 'no-store'});
    if (!r.ok) {
      status.textContent = `policy: 取得失敗 (GitHub側, ${r.status})`;
      return;
    }
    const blob = await r.blob();
    status.textContent = `policy: 「${entry.name}」をロボットに転送中…`;
    uploadPolicyBlob(blob, `policy: 「${entry.name}」転送完了 -- 上で"uploaded"を選んで実行`,
        undefined, /^omni/i.test(entry.name));
  } catch (e) {
    status.textContent = 'policy: network error (この端末側)';
  }
});

// Records this robot's own telemetry (attitude chief among it -- see
// tick()'s own call into record()) into the phone's IndexedDB for as long
// as this page is open, regardless of whether any server is configured or
// reachable: the phone is the only durable copy that exists the moment a
// sample is taken, since the AtomS3 itself has no room to keep one (see
// this file's own top comment) and a server -- if there is one at all --
// may be an offline robot AP away. Syncing out to a server, when one is
// configured and answers, is purely opportunistic on top of that; nothing
// here depends on it ever succeeding.
const FieldLog = (() => {
  const DB_NAME = 'kxr-field-log';
  const STORE = 'records';
  // A day boundary on the PHONE's own clock, not the server's: this only
  // groups records into a session name for a human skimming filenames
  // later, and a phone with no network at all still has a clock. The
  // server folders by the date IT received the batch (see log_server.py's
  // own comment on why), which is the authoritative one.
  let session = null;
  let dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, {keyPath: 'id', autoIncrement: true});
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  function sessionName() {
    if (session) return session;
    const d = new Date();
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
              + `-${String(d.getDate()).padStart(2, '0')}`;
    session = `${ROBOT}_${day}`;
    return session;
  }

  // Not every 100 ms tick: a control-loop-rate log is more data than a
  // later training run wants to page through for what is fundamentally a
  // slowly-changing attitude signal, and it is this phone's own battery
  // and storage paying for the density. Once every this many ticks.
  const LOG_EVERY_N_TICKS = 5;  // 100 ms * 5 = 2 Hz
  let tickCount = 0;

  async function record(t) {
    tickCount++;
    if (tickCount % LOG_EVERY_N_TICKS !== 0) return;
    const db = await openDb();
    const row = {
      session: sessionName(),
      robot: ROBOT,
      ts: Date.now(),           // ms since epoch, phone clock
      state: t.state, actor: t.actor,
      vx: t.vx, wz: t.wz,
      gravity: t.gravity,
      home_err: t.home_err, err: t.err,
      // Per real servo, same order as servoIds (see SERVO_IDS's own
      // comment): the id array travels with every record rather than once
      // per file, so a single line is enough to know what pulse[i]/
      // target[i] are the i-th of, even read back out of context later.
      servoIds: SERVO_IDS, pulse: t.pulse, target: t.target,
      synced: 0,
    };
    db.transaction(STORE, 'readwrite').objectStore(STORE).add(row);
  }

  async function unsyncedBatch(limit) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const out = [];
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).openCursor();
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur || out.length >= limit) { resolve(out); return; }
        if (cur.value.synced === 0) out.push(cur.value);
        cur.continue();
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function markSynced(ids) {
    const db = await openDb();
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    // Deleted, not flagged: once the server linked from #logServer has a
    // copy, keeping a second one on the phone forever just spends the
    // phone's own storage on data this page has no other use for.
    for (const id of ids) store.delete(id);
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function unsyncedCount() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).count();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  return {record, unsyncedBatch, markSynced, unsyncedCount};
})();

// The server is a plain "host:port" the operator types in once (see
// #logServer/#logServerSave below); persisted per-phone in localStorage,
// which -- like IndexedDB above -- is private to this page's own origin
// and so survives a reload but not a different phone.
function logServerUrl() {
  const hostport = localStorage.getItem('kxrLogServer');
  return hostport ? `http://${hostport}` : null;
}

document.getElementById('logServer').value =
  localStorage.getItem('kxrLogServer') || '';
document.getElementById('logServerSave').addEventListener('click', () => {
  const v = document.getElementById('logServer').value.trim();
  if (v) localStorage.setItem('kxrLogServer', v);
  else localStorage.removeItem('kxrLogServer');
  syncNow();
});

// The log server is very often on a different network than whatever this
// robot is joined to right now (e.g. the robot is still on its own
// STANDALONE_AP -- see net::useOwnAccessPoint() -- because that is the only
// network it had when it was carried out here). Reaching net's own Wi-Fi
// setup form used to mean walking back to the robot and double-clicking its
// button (see status_mode.cpp's onDoubleClick); this does the same thing
// (net::beginProvisioning(), via POST /provision) from wherever this phone
// already is.
document.getElementById('wifiSetup').addEventListener('click', async () => {
  const statusEl = document.getElementById('logStatus');
  try {
    await fetch('/provision', {method: 'POST'});
  } catch (e) {
    // Expected as often as not: beginProvisioning() restarts this robot's
    // own AP (see its own comment in net.cpp) even when this phone is
    // already joined to it, which can drop the very request that asked for
    // it. That is not a failure -- the poll below is what actually finds
    // out whether it worked.
  }
  // A single reload after a fixed pause guessed wrong about how long the AP
  // takes to come back up and this phone to rejoin it (that first version of
  // this button did exactly that, and it under-shot in practice). Polling
  // for "/" to answer again and reloading the moment it does is right
  // whether that takes one second or fifteen.
  let tries = 0;
  const MAX_TRIES = 20;  // ~20 s
  const poll = async () => {
    tries++;
    statusEl.textContent = `log: opening Wi-Fi setup… (${tries}/${MAX_TRIES})`;
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 1000);
      const r = await fetch('/', {cache: 'no-store', signal: ctrl.signal});
      clearTimeout(t);
      if (r.ok) { location.reload(); return; }
    } catch (e) {
      // Not reachable yet -- keep polling below.
    }
    if (tries >= MAX_TRIES) {
      // Most likely this phone was on a REAL Wi-Fi network, not this
      // robot's own AP: beginProvisioning() only restarts the robot's
      // radio, it cannot move this phone onto a different network by
      // itself, so no amount of polling from here would ever succeed.
      statusEl.textContent = `log: could not reach Wi-Fi setup automatically`
        + ` -- join "${ROBOT}-wifi" on this phone's own Wi-Fi settings, then`
        + ` reload this page`;
      return;
    }
    setTimeout(poll, 1000);
  };
  setTimeout(poll, 1000);
});

let syncing = false;
async function syncNow() {
  if (syncing) return;
  const base = logServerUrl();
  const unsynced = await FieldLog.unsyncedCount().catch(() => 0);
  const statusEl = document.getElementById('logStatus');
  if (!base) {
    statusEl.textContent = `log: ${unsynced} saved on phone · no server set`;
    return;
  }
  syncing = true;
  try {
    // A short-timeout health check first: this runs every 15 s (see
    // setInterval below) for as long as the page is open, and a server
    // that is merely unreachable right now (wrong network, robot on its
    // own AP, laptop asleep) must fail that fast and quiet rather than
    // hang a fetch every cycle.
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2000);
    await fetch(`${base}/health`, {signal: ctrl.signal, cache: 'no-store'});
    clearTimeout(timer);

    const batch = await FieldLog.unsyncedBatch(500);
    if (batch.length === 0) {
      statusEl.textContent = `log: 0 saved on phone · synced to ${base}`;
      return;
    }
    const records = batch.map(r => ({
      ts: r.ts, state: r.state, actor: r.actor, vx: r.vx, wz: r.wz,
      gravity: r.gravity, home_err: r.home_err, err: r.err,
      servoIds: r.servoIds, pulse: r.pulse, target: r.target,
    }));
    const resp = await fetch(`${base}/upload`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({robot: ROBOT, session: batch[0].session, records}),
    });
    if (resp.ok) {
      await FieldLog.markSynced(batch.map(r => r.id));
      const left = await FieldLog.unsyncedCount().catch(() => 0);
      statusEl.textContent = `log: ${left} saved on phone · `
        + `+${records.length} sent to ${base}`;
    } else {
      statusEl.textContent = `log: ${unsynced} saved on phone · `
        + `${base} rejected upload (${resp.status})`;
    }
  } catch (e) {
    statusEl.textContent = `log: ${unsynced} saved on phone · `
      + `${base} unreachable`;
  } finally {
    syncing = false;
  }
}
setInterval(syncNow, 15000);
syncNow();

// Deliberately NOT like rise/sit (mode 3/4), which fire once and spring back
// to run after 400 ms: there is nothing here to know a motion has finished
// (see Rcb4Link::callMotion's own comment), so this stays in mode 5 -- and
// off writing any servo target at all -- until run or hold is pressed on
// purpose. That is the manual recovery the device's own State::MOTION
// expects, not a bug in this button.
document.getElementById('motionGo').addEventListener('click', () => {
  motionNumber = +motionSel.value;
  mode = 5;
  dragging = null; kx = 0; ky = 0; draw();
});

// Voice-triggered motion calls -- "<number>番" ("number 5", say) runs that
// motion-table slot exactly the way picking it from motionSel and pressing
// "call motion" already does (see that handler just above): both paths
// below only ever set motionNumber/mode, the same two variables, so every
// existing safeguard (server-side State::IDLE gating, the manual-recovery
// comment above) applies unchanged either way.
//
// Two input paths, because only one of them works on THIS page today:
//
// 1. A plain text field (voiceText/voiceGo). Typing "5番" and pressing
//    Enter/実行 needs nothing beyond what every page already has -- and
//    critically, so does using the PHONE'S OWN KEYBOARD dictation button
//    to fill it: that is an OS-level feature of the keyboard itself, not
//    a page permission, so it works over plain HTTP exactly the same as
//    typing does. This is the path that actually functions right now.
//
// 2. webkitSpeechRecognition (voiceBtn), modelled on
//    https://github.com/iory/atoms3-voice-control (Web Speech API in the
//    page, recognized text handled client-side) -- but that firmware's
//    own HTTPS/local-ip.sh certificate machinery is deliberately NOT
//    ported here: SpeechRecognition itself requires a secure context
//    (HTTPS or localhost) by browser policy, and this page is served
//    over plain HTTP from the M5StickC's own WebServer, so the API is
//    simply unavailable as things stand -- see the RAM-cost discussion
//    at this repo's own beginUpload() for why a TLS server was not
//    added just to unlock it. The button below detects this and disables
//    itself with an explanation, pointing at path 1 instead; whoever
//    gets this device onto a secure origin later (a reverse proxy, a
//    browser flag, or eventually porting that certificate system) gets a
//    working push-to-talk button for free, no further change here.
(() => {
  const status = document.getElementById('voiceStatus');
  const textInput = document.getElementById('voiceText');
  const textGo = document.getElementById('voiceGo');

  // Digits followed by "番" ("5番" == motion table slot 5), anywhere in
  // the utterance -- not anchored to the whole string, since a spoken
  // (or dictated) sentence carries filler words a strict match would
  // reject outright ("5番お願い" is exactly as valid an ask as bare
  // "5番").
  const NUMBER_RE = /([0-9]+)\s*番/;

  // This robot's own motion names (see tools/motions_from_h4p.py /
  // policy.cpp's own kMotions[]) are kanji, but a spoken command does not
  // reliably transcribe as the same kanji -- a compound the recognizer
  // is unsure of often comes back as its reading instead, in hiragana or
  // katakana. Hand-authored per name (the list is short and fixed, not
  // worth pulling in a real kanji-to-reading engine for): update this if
  // that table ever changes. Matched as a plain substring, same leniency
  // NUMBER_RE already gives filler words ("前進して" still finds "前進").
  const MOTION_READINGS = {
    '一定歩行前（3回)': 'いっていほこうまえ',
    '一定歩行後（3回）': 'いっていほこうあと',
    '左旋回（３回）': 'ひだりせんかい',
    '右旋回（3回）': 'みぎせんかい',
    '前進': 'ぜんしん',
    '後進': 'こうしん',
    '左移動': 'ひだりいどう',
    '右移動': 'みぎいどう',
    '旋回左': 'せんかいひだり',
    '旋回右': 'せんかいみぎ',
    'ゆっくり歩行前': 'ゆっくりほこうまえ',
    'ゆっくり歩行後': 'ゆっくりほこうあと',
    '手を振る': 'てをふる',
    'バタバタする': 'ばたばたする',
    '首を振る': 'くびをふる',
    'ホームポジション': 'ほーむぽじしょん',
    '電圧低下': 'でんあつていか',
  };

  // Katakana -> hiragana (U+30A1-U+30F6 sit exactly 0x60 above their
  // hiragana counterparts), so a recognizer that rendered a reading in
  // katakana still matches MOTION_READINGS' own hiragana.
  function toHiragana(s) {
    return s.replace(/[ァ-ヶ]/g,
        (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  }

  // "<N>番" first (unambiguous when present), then the motion's own kanji
  // name as a plain substring either way (recognized text inside the
  // name, or the name inside a longer recognized sentence), then its
  // reading the same way. First match wins; MOTIONS is short enough that
  // which of several partial matches "wins" has never needed a tie-break.
  function findMotion(text) {
    const m = text.match(NUMBER_RE);
    if (m) {
      const num = parseInt(m[1], 10);
      const known = MOTIONS.find(([n]) => n === num);
      if (known) return known;
    }
    for (const known of MOTIONS) {
      const name = known[1];
      if (text.includes(name) || name.includes(text)) return known;
    }
    const reading = toHiragana(text);
    for (const known of MOTIONS) {
      const target = MOTION_READINGS[known[1]];
      if (target && (reading.includes(target) || target.includes(reading))) {
        return known;
      }
    }
    return null;
  }

  function runMotion(text) {
    const known = findMotion(text);
    if (!known) {
      status.textContent = `認識: 「${text}」(該当する動作が見つかりません)`;
      return;
    }
    const [num, name] = known;
    motionNumber = num;
    mode = 5;
    dragging = null; kx = 0; ky = 0; draw();
    status.textContent = `認識: 「${text}」-> ${num}番「${name}」を実行`;
    status.className = '';
  }

  function runFromTextField() {
    const text = textInput.value.trim();
    if (!text) return;
    runMotion(text);
    textInput.value = '';
  }
  textGo.addEventListener('click', runFromTextField);
  textInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') runFromTextField();
  });

  const btn = document.getElementById('voiceBtn');
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!window.isSecureContext || !Recognition) {
    btn.disabled = true;
    btn.title = window.isSecureContext
        ? '音声認識に対応していないブラウザです'
        : 'このページは http なので音声認識APIは使えません -- 下の入力欄でキーボードのマイクを使ってください';
    return;
  }

  const recognition = new Recognition();
  recognition.lang = 'ja-JP';
  recognition.continuous = false;
  recognition.interimResults = true;
  let listening = false;

  recognition.onresult = (ev) => {
    const result = ev.results[ev.results.length - 1];
    const text = result[0].transcript;
    if (result.isFinal) {
      runMotion(text);
    } else {
      status.textContent = `聞き取り中: 「${text}」`;
      status.className = 'interim';
    }
  };
  recognition.onerror = (ev) => {
    status.textContent = `音声認識エラー: ${ev.error}`;
    status.className = '';
  };
  recognition.onend = () => {
    listening = false;
    btn.setAttribute('aria-pressed', 'false');
  };

  // Push-to-talk, like the reference firmware's own button: held down
  // while speaking, released when done, rather than always-on listening
  // that would also pick up the robot's operator talking to someone else
  // in the room.
  function start(ev) {
    ev.preventDefault();
    if (listening) return;
    listening = true;
    btn.setAttribute('aria-pressed', 'true');
    status.textContent = '聞いています…';
    status.className = 'interim';
    try {
      recognition.start();
    } catch (e) {
      // start() throws if called while already running (e.g. a stray
      // double-fire of pointerdown) -- recognition's own onend/onerror
      // will still land normally, so there is nothing else to do here.
    }
  }
  function stop() {
    if (!listening) return;
    recognition.stop();
  }
  btn.addEventListener('pointerdown', start);
  btn.addEventListener('pointerup', stop);
  btn.addEventListener('pointerleave', stop);
  btn.addEventListener('pointercancel', stop);
})();

// Pinned to the viewport (see #estop's CSS) and needs no coordinates from
// the stick's own layout, so it works even when that layout has gone wrong.
document.getElementById('estop').addEventListener('click', () => {
  dragging = null;
  mode = 2;  // hold
  kx = 0; ky = 0;
  setFromKnob();
});

// The same 9 byte frame the USB client sends, hex in a query string. A GET
// keeps the device's parser to a string compare and a hex decode.
function frame() {
  const b = new Uint8Array(9), d = new DataView(b.buffer);
  // Bit 7 selects the attitude source: clear = the IMU, set = the loaded
  // policy's stance constant. Default is the constant, which is what every
  // successful run of this robot has used.
  b[0] = 0xA5; b[1] = useImu ? mode : (mode | 0x80);
  if (mode === 5) {
    // Request::MOTION: vx is a motion-table slot number here, not a
    // velocity, so it is sent raw rather than scaled by 1000 like an m/s.
    d.setInt16(2, motionNumber, true);
    d.setInt16(4, 0, true);
    d.setInt16(6, 0, true);
  } else {
    d.setInt16(2, Math.round(vx * 1000), true);
    d.setInt16(4, Math.round(vy * 1000), true);
    d.setInt16(6, Math.round(wz * 1000), true);
  }
  let sum = 0; for (let i = 0; i < 8; i++) sum += b[i];
  b[8] = sum & 0xFF;
  return Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
}

// The M5StickV's own object-detection firmware (atom/m5stickv/
// object_detection_I2C_slave.py) writes one or more back-to-back records
// into this buffer, each starting with a type byte (TYPE_NN=0,
// TYPE_APRILTAG=1, TYPE_RED=2, TYPE_GREEN=3, TYPE_APRIL3D=4,
// TYPE_APRIL3D_COLOR=5, TYPE_CUBE_FACE=6, TYPE_CUBE_BBOX=7) and then that
// type's own fixed-size fields. Only the FIRST record is actually decoded
// here -- the common case is one detection mode enabled at a time, so
// the buffer is usually several records of the SAME type back to back,
// and RECORD_SIZE below is enough to at least count those -- rather than
// walking a fully general mixed-type stream, which would need every
// type's exact size right (several are still being extended on the
// MaixPy side) to avoid parsing off into garbage. Good enough for "what
// kind of thing, and how many", which is what a glance at this row is
// for; the M5v settings page's own hex dump (removed) was never that.
const M5V_TYPE_NAMES = {
  0: '物体', 1: 'AprilTag', 2: '赤', 3: '緑',
  4: 'AprilTag3D', 5: 'AprilTag3D+色', 6: 'キューブ面', 7: 'キューブ候補',
};
const M5V_RECORD_SIZE = {0: 11, 1: 20, 2: 9, 3: 9};
function describeM5StickV(bytes) {
  if (!bytes || bytes.length === 0) return '検出なし';
  const type = bytes[0];
  const name = M5V_TYPE_NAMES[type] ?? `不明(${type})`;
  let detail = '';
  if (type === 0 && bytes.length >= 11) {
    detail = ` class${bytes[10]}`;  // no label table on this device -- see
                                     // object_detection_I2C_slave.py's own
                                     // comment on why classification stays
                                     // a bare id here.
  } else if (type === 1 && bytes.length >= 19) {
    detail = ` #${bytes[17] | (bytes[18] << 8)}`;
  }
  const size = M5V_RECORD_SIZE[type];
  const count = size ? Math.floor(bytes.length / size) : 1;
  return count > 1 ? `${name}${detail} ×${count}` : `${name}${detail}`;
}

const STATES = {0:'idle', 1:'running', 2:'holding', 3:'FAULT', 4:'homing',
                5:'transition', 6:'motion'};
// Filled in by loadInfo() -- this robot's own lib/policy/policy.cpp
// kActors[] names, in order, so a build with only "walk" (most of these
// robots have no getup policy at all) is not shown a nonexistent "getup".
let ACTORS = [];
let inflight = false;
async function tick() {
  if (inflight) return;   // one request at a time; the device serves one
  inflight = true;
  try {
    const r = await fetch('/c?f=' + frame(), {cache:'no-store'});
    const t = await r.json();
    if (!t.live) {
      // The page is served by a task that runs whatever the AtomS3 is doing,
      // so it loads even when nothing is listening to it. Saying so beats
      // looking broken.
      document.getElementById('state').textContent =
        'not in POLICY mode — hold the AtomS3 button until it says POLICY';
      return;
    }
    for (const b of document.querySelectorAll('button[data-mode]')) {
      b.setAttribute('aria-pressed', +b.dataset.mode === t.state ? 'true' : 'false');
    }
    CUR_ACTOR = t.actor & 0x7f;
    document.getElementById('latBtn').disabled = !omniActive();
    document.getElementById('state').textContent =
      `${STATES[t.state] ?? '?'} · ${ACTORS[t.actor & 0x7f] ?? '?'}`
      + `${omniActive() ? ' (omni)' : ''}`
      + `${t.actor & 0x80 ? '*' : ''}`
      + (t.pc && t.pc[2] ? ` · PC policy (rtt ${t.pc[5].toFixed(1)} ms, miss ${t.pc[4]})`
         : t.pc && t.pc[1] ? ' · PC paired' : '')
      + ` · vx ${t.vx.toFixed(2)} wz ${t.wz.toFixed(2)}`
      + ` · ${t.loop_ms.toFixed(0)} ms · err ${t.err}`;
    document.getElementById('motionGo').setAttribute(
      'aria-pressed', t.state === 6 ? 'true' : 'false');
    // Published unconditionally by the device (see net::Telemetry::gravity),
    // so this updates in every state, not only while running -- level is
    // [0,0,-1]. Approximate on purpose: this is a glance-at indicator, not
    // an instrument, so the box tilting the right way matters more than the
    // exact angle.
    if (Array.isArray(t.gravity)) {
      const [gx, gy, gz] = t.gravity;
      const pitchDeg = Math.atan2(gx, -gz) * 180 / Math.PI;
      const rollDeg = Math.atan2(gy, -gz) * 180 / Math.PI;
      document.getElementById('tiltbox').style.transform =
        `rotateX(${(-pitchDeg).toFixed(1)}deg) rotateZ(${rollDeg.toFixed(1)}deg)`;
      document.getElementById('atttext').textContent =
        `roll ${rollDeg.toFixed(1)}° pitch ${pitchDeg.toFixed(1)}°`;
      // The raw vector, to one more decimal than roll/pitch need: while
      // "attitude: fixed" (the default -- see the button below) this is a
      // constant, [0,0,-1]-ish, and does NOT move when the robot is tilted.
      // That is not a bug in this display; it is what "fixed" means. Toggle
      // to "attitude: IMU" to see it track the real sensor instead.
      document.getElementById('attraw').textContent =
        `g ${gx.toFixed(3)} ${gy.toFixed(3)} ${gz.toFixed(3)}`;
    }
    // The M5StickV I2C bridge's last poll (see net::Telemetry::m5stickv_ok's
    // own comment) -- published unconditionally, like gravity, so this
    // reads stale-but-present rather than blank between the (much slower)
    // polls PolicyMode actually does. See describeM5StickV()'s own
    // comment for what this decodes and why only the first record.
    if (Array.isArray(t.m5v_data)) {
      document.getElementById('m5vStatus').textContent = t.m5v_ok
        ? `M5StickV: ${describeM5StickV(t.m5v_data)}`
        : 'M5StickV: not answering';
    }
    // After the display update, not before: a throw above (a field this
    // build's /c happens not to send) must not silently stop logging, but
    // logging stale/partial t must not happen either -- see FieldLog's own
    // throttling for why this is safe to call at the full 10 Hz tick rate.
    FieldLog.record(t);
  } catch (e) {
    document.getElementById('state').textContent = 'no answer from the robot';
  } finally {
    inflight = false;
  }
}
// 10 Hz, which is what the device's failsafe expects: it stands after 0.5 s
// of silence and frees the servos after 3.
setInterval(tick, 100);

// A page that loses focus cannot see a pointer come back up, and a robot left
// walking because someone switched apps is the failure worth guarding.
// Zeroing the stick alone is not enough on a robot whose walk policy was
// never trained to stand still (VX_MIN > 0, from /info): the device clamps
// UP to VX_MIN rather than stopping, so a blur used to leave it walking at
// the slowest trained speed instead of standing. Only actually leaving
// "run" (mode 2, hold) stops it.
addEventListener('blur', () => {
  dragging = null; mode = 2; kx = 0; ky = 0; setFromKnob();
});

// Keeps the stick sized to whatever #stickwrap actually has room for --
// see its own comment in <style> -- rather than trusting the 280x280 it
// happened to load at. ResizeObserver catches what a bare 'resize' listener
// would not: the on-screen keyboard, a browser chrome bar hiding/showing, or
// this very box changing size for a reason that was never a window resize.
new ResizeObserver(sizeStick).observe(document.getElementById('stickwrap'));
sizeStick();

// Two more ways a browser can zoom in over this page's own objection
// (user-scalable=no is not honoured everywhere): Safari's pinch gesture, and
// a double-tap. Either one is exactly how the stick previously ended up
// oversized with the mode buttons scrolled out of reach.
addEventListener('gesturestart', e => e.preventDefault());
let lastTouchEndMs = 0;
addEventListener('touchend', e => {
  const now = Date.now();
  if (now - lastTouchEndMs < 350) e.preventDefault();
  lastTouchEndMs = now;
}, {passive: false});
</script></body></html>)HTML";
/// Phase 3's candidate browser, at /robots -- reachable from kWebPage's own
/// .robotsec link, always shown -- see net.cpp's own buildCandidatesJson()
/// comment: /candidates (which this page alone calls) is the ONLY place
/// this scan is allowed to run from any more.
/// A separate page, not an in-page panel, because a phone screen has no
/// room for both the stick/mode controls AND a per-candidate 3D view at
/// once -- an earlier version tried cramming a collapsible viewer into
/// kWebPage itself and it was unusable (worse: kWebPage's own periodic
/// /info poll rebuilt that panel from scratch every few seconds, which
/// silently closed whatever the operator had open -- see kWebPage's own
/// renderCandidates() comment). Two screens within this one page (grid,
/// then viewer), not two separate pages, so switching back to the grid
/// needs no round trip and does not lose the already-fetched candidate
/// list -- only "Control" at the top (back to kWebPage) is a real
/// navigation.
const char kRobotPickerPage[] PROGMEM = R"HTML(<!doctype html>
<html lang="ja"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>候補ロボット</title>
<style>
  :root { color-scheme: dark; }
  html,body { height:100%; margin:0; }
  body { font:15px/1.4 -apple-system,system-ui,sans-serif;
         background:#111; color:#eee; display:flex; flex-direction:column;
         overflow:hidden; }
  header { padding:10px 14px; background:#1b1b1b; flex:0 0 auto;
           display:flex; align-items:center; gap:10px; }
  a.back { color:#7ab8ff; font-size:14px; text-decoration:none; flex:0 0 auto; }
  h1 { font-size:15px; margin:0; font-weight:600; flex:1 1 auto; min-width:0;
       overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }

  /* ---- grid screen: every candidate at once, tap one to view it ---- */
  #grid { flex:1 1 auto; min-height:0; overflow:auto; padding:14px;
          display:grid; grid-template-columns:repeat(auto-fill,minmax(140px,1fr));
          gap:10px; align-content:start; }
  #grid.hide { display:none; }
  .card { background:#1b1b1b; border:1px solid #333; border-radius:10px;
          padding:14px 10px; text-align:center; }
  .card.current { border-color:#2b6f4a; }
  .card .name { font-size:15px; font-weight:600; word-break:break-all; }
  .card .diff { font-size:11px; color:#678; margin-top:4px;
                font-variant-numeric:tabular-nums; }
  .card .tag { font-size:10px; color:#4a9; margin-top:4px; }
  #empty { grid-column:1/-1; padding:10px 4px; color:#9aa; font-size:14px;
           line-height:1.6; }
  #empty button { margin-top:14px; padding:10px 16px; background:#2b2f36;
                  color:#eee; border:0; border-radius:8px; font-size:14px; }

  /* ---- viewer screen: one candidate, from any angle ---- */
  #viewer { flex:1 1 auto; min-height:0; display:none; flex-direction:column; }
  #viewer.show { display:flex; }
  #stage { position:relative; flex:1 1 auto; min-height:0; background:#0b0d10; }
  #stage canvas { width:100%; height:100%; display:block; touch-action:none; }
  #loading { position:absolute; inset:0; display:flex; align-items:center;
             justify-content:center; color:#9aa; font-size:13px;
             background:rgba(11,13,16,.6); }
  #loading.hide { display:none; }
  .hint { position:absolute; left:10px; bottom:10px; font-size:11px;
          color:#9aa; text-shadow:0 1px 3px #000; }
  .viewerbar { flex:0 0 auto; display:flex; gap:8px; padding:10px 14px;
               background:#1b1b1b; }
  .viewerbar button { flex:1 1 auto; padding:14px 0; border:0; border-radius:10px;
                       font:600 15px/1 inherit; color:#eee; }
  #btnBack { background:#2b2f36; }
  #btnGo { background:#2b4a2b; }
  #btnGo:disabled { background:#2b2f36; color:#678; }
</style></head><body>
<header>
  <a class="back" href="/">&larr; Control</a>
  <h1 id="title">候補ロボット</h1>
</header>
<div id="grid"></div>
<div id="viewer">
  <div id="stage">
    <canvas id="view"></canvas>
    <div id="loading">loading…</div>
    <div class="hint">ドラッグ=回転 / ホイール・ピンチ=ズーム</div>
  </div>
  <div class="viewerbar">
    <button id="btnBack" type="button">&larr; 候補一覧</button>
    <button id="btnGo" type="button">この子に決める</button>
  </div>
</div>
<script type="importmap">
{
  "imports": {
    "three": "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js",
    "three/examples/jsm/controls/OrbitControls.js": "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js",
    "three/examples/jsm/loaders/GLTFLoader.js": "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js",
    "three/examples/jsm/loaders/DRACOLoader.js": "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/DRACOLoader.js",
    "three/examples/jsm/loaders/ColladaLoader.js": "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/ColladaLoader.js",
    "three/examples/jsm/loaders/STLLoader.js": "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/STLLoader.js",
    "urdf-loader": "https://cdn.jsdelivr.net/npm/urdf-loader@0.13.1/src/URDFLoader.js"
  }
}
</script>
<script>
// Deliberately a CLASSIC script, not type="module": everything in here --
// the candidate grid, "Control" navigation, and "この子に決める" -- is
// same-origin only (this device's own /info and /robot) and MUST keep
// working with no internet at all, since a robot's own control network
// often has none. The three.js/CDN-dependent 3D preview lives in
// ensureThree() below instead, behind a dynamic import() reached only
// when a candidate is actually tapped -- see that function's own comment
// for why: an EARLIER version of this page put the CDN imports at the
// top of a <script type="module">, which per the ES module spec means a
// single slow or unreachable import (jsdelivr.net/github.io, on
// whatever network this phone is actually on right now) silently kept
// the ENTIRE module -- grid included -- from ever running at all. That
// is what "真っ黒で何も表示されていない" (a black screen, nothing shown)
// actually was: not a rendering bug, but every line of JS on the page
// failing to execute because ONE of five unrelated imports never
// resolved.
const $ = (s) => document.querySelector(s);
const gridEl = $('#grid');
const viewerEl = $('#viewer');
const titleEl = $('#title');

let ROBOT = null;    // this unit's own current identity, from /info
let CURRENT = null;  // the candidate name the viewer screen is showing

function showGrid() {
  viewerEl.classList.remove('show');
  gridEl.classList.remove('hide');
  titleEl.textContent = '候補ロボット';
  CURRENT = null;
  if (window.clearModel) window.clearModel();
}
function showViewer(name) {
  CURRENT = name;
  gridEl.classList.add('hide');
  viewerEl.classList.add('show');
  titleEl.textContent = name;
  $('#loading').classList.remove('hide');
  $('#loading').textContent = `3D表示を準備中…`;
  $('#btnGo').disabled = true;
  $('#btnGo').textContent = 'この子に決める';
  // ensureThree() (see below) is the one call in this whole page that
  // reaches outside this device -- everything up to here already
  // happened with no network but this unit's own.
  ensureThree()
      .then(() => { if (CURRENT === name) loadRobot(name); })
      .catch((err) => {
        if (CURRENT !== name) return;
        $('#loading').textContent =
            '3Dプレビューを読み込めませんでした。インターネット接続を確認してください' +
            '(この子に決めるボタン自体は使えます)。';
        $('#btnGo').disabled = false;
        console.error(err);
      });
}
$('#btnBack').addEventListener('click', showGrid);

// /candidates, not /info -- see net.cpp's own buildCandidatesJson()
// comment: this is the ONE deliberate place that scan is allowed to run
// from, which is exactly why it has never been polled here on a timer
// either (see the removed setInterval this replaced -- same incident).
async function loadCandidates() {
  try {
    const info = await (await fetch('/candidates', {cache: 'no-store'})).json();
    ROBOT = info.robot;
    renderGrid(info.candidates || []);
  } catch (e) {
    gridEl.innerHTML = '<div id="empty">この機体に接続できません。<br>ページを再読み込みしてください。</div>';
  }
}

function renderGrid(candidates) {
  gridEl.innerHTML = '';
  if (!candidates.length) {
    const div = document.createElement('div');
    div.id = 'empty';
    div.innerHTML =
        '候補ロボットが見つかりません。<br>' +
        'RCB-4にサーボが配線されているか、BRIDGE以外のモードになっているか確認してください。' +
        '<br><button type="button" id="retry">再読み込み</button>';
    gridEl.appendChild(div);
    $('#retry').addEventListener('click', loadCandidates);
    return;
  }
  candidates.forEach((c) => {
    const card = document.createElement('div');
    card.className = 'card' + (c.name === ROBOT ? ' current' : '');
    card.innerHTML =
        `<div class="name">${c.name}</div>` +
        `<div class="diff">diff ${c.diff}</div>` +
        (c.name === ROBOT ? '<div class="tag">現在</div>' : '');
    card.addEventListener('click', () => showViewer(c.name));
    gridEl.appendChild(card);
  });
}
loadCandidates();
// Deliberately NOT polled on a timer -- see kWebPage's own top-of-page
// comment on why: this scan runs over the RCB-4's own UART regardless of
// which mode the robot is actually in (gated off only during BRIDGE
// mode's own passthrough, NOT during POLICY mode's own real-time use of
// that same UART), and polling it every few seconds was measured
// stalling the WHOLE main loop -- unresponsive button, a half-drawn
// STATUS screen, a phone stuck on "connecting" -- badly enough to look
// like three unrelated bugs. One scan per page load is enough; the empty
// state's own "再読み込み" button covers "I just plugged the servos in".

// "この子に決める": the HTTP-reachable equivalent of RobotSelectMode's own
// double-click -- see net::requestRobotSelect()'s own comment for why
// this only hands the name off rather than acting on it here. The unit
// saves it to NVS and restarts on its own right after (see main.cpp's own
// loop()), so there is nothing left to poll for once this answers ok --
// the page simply goes quiet along with the robot. Same-origin, same as
// everything else above -- deciding never needed the 3D preview to have
// worked in the first place.
$('#btnGo').addEventListener('click', async () => {
  const btn = $('#btnGo');
  btn.disabled = true;
  btn.textContent = '設定中…';
  let ok = false;
  try {
    const r = await fetch('/robot', {
      method: 'POST',
      headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      body: 'name=' + encodeURIComponent(CURRENT),
    });
    ok = r.ok;
  } catch (e) { ok = false; }
  if (ok) {
    btn.textContent = `再起動します (${CURRENT}) …`;
  } else {
    btn.textContent = '失敗 -- もう一度';
    btn.disabled = false;
  }
});

// ---------- three.js, loaded on demand, one robot at a time ----------
// The SAME models the GitHub Pages viewer (~/kxreus/docs/urdf_viewer,
// Phase 2) serves, fetched from that SAME host (its own CDN, already
// serving the Draco-compressed glTF meshes with correct content types)
// rather than mirrored onto this device.
const MODELS_BASE = 'https://inabajsk.github.io/kxreus/urdf_viewer/models';
const DRACO_BASE = 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/draco/';

let THREE, OrbitControls, GLTFLoader, DRACOLoader, URDFLoader;
let renderer, scene, camera, controls, ground, dracoLoader, current = null;
let threeReady = null;  // memoized promise -- see ensureThree()

// Dynamic import(), not a static one -- a static import at the top of a
// module blocks that WHOLE module (see this script's own top comment).
// import() only ever runs when a candidate is actually tapped, races
// against a timeout so an unreachable CDN fails loudly in a few seconds
// rather than hanging this button forever, and is memoized so a second
// tap (a different candidate) does not repeat the network round trip.
function ensureThree() {
  if (threeReady) return threeReady;
  const timeout = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('timed out reaching the 3D viewer CDN')), 8000));
  const imports = Promise.all([
    import('three'),
    import('three/examples/jsm/controls/OrbitControls.js'),
    import('three/examples/jsm/loaders/GLTFLoader.js'),
    import('three/examples/jsm/loaders/DRACOLoader.js'),
    import('urdf-loader'),
  ]).then(([t, oc, gl, dl, ul]) => {
    THREE = t; OrbitControls = oc.OrbitControls; GLTFLoader = gl.GLTFLoader;
    DRACOLoader = dl.DRACOLoader; URDFLoader = ul.default;
    setupScene();
  });
  threeReady = Promise.race([imports, timeout]).catch((err) => {
    threeReady = null;  // let a later tap try again rather than staying broken forever
    throw err;
  });
  return threeReady;
}

function setupScene() {
  const canvas = $('#view');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0d10);
  camera = new THREE.PerspectiveCamera(50, 1, 0.01, 1000);
  camera.up.set(0, 0, 1);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x33261a, 1.15));
  const dir = new THREE.DirectionalLight(0xffffff, 2.0);
  dir.position.set(3, -2, 5);
  scene.add(dir);
  ground = new THREE.GridHelper(4, 20, 0x3a4550, 0x1c222a);
  ground.rotation.x = Math.PI / 2;
  scene.add(ground);
  dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath(DRACO_BASE);

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w && h && (canvas.width !== w || canvas.height !== h)) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  }
  // Only rendered while the viewer screen is actually showing -- the grid
  // screen has no 3D content, and a phone GPU has no reason to keep
  // rendering a scene nobody can see.
  (function animate() {
    if (viewerEl.classList.contains('show')) {
      resize();
      controls.update();
      renderer.render(scene, camera);
    }
    requestAnimationFrame(animate);
  })();
}

function frame(obj) {
  const box = new THREE.Box3().setFromObject(obj);
  if (box.isEmpty()) return;
  const c = box.getCenter(new THREE.Vector3());
  const s = box.getSize(new THREE.Vector3());
  const r = Math.max(s.x, s.y, s.z) || 1;
  controls.target.copy(c);
  camera.position.set(c.x + r * 1.3, c.y - r * 1.6, c.z + r * 1.1);
  camera.near = r / 100;
  camera.far = r * 60;
  camera.updateProjectionMatrix();
  ground.position.set(c.x, c.y, box.min.z);
  ground.scale.setScalar(Math.max(1, r * 2.2));
}

window.clearModel = function clearModel() {
  if (current) {
    scene.remove(current);
    current.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    current = null;
  }
};

function loadRobot(name) {
  clearModel();
  $('#loading').classList.remove('hide');
  $('#loading').textContent = `loading ${name}…`;
  const manager = new THREE.LoadingManager();
  const loader = new URDFLoader(manager);
  loader.packages = (pkg) => `${MODELS_BASE}/${pkg}`;
  // See docs/urdf_viewer/index.html's own comment: every mesh in these
  // URDFs was pre-converted to Draco-compressed glTF, so this always
  // reads through GLTFLoader regardless of the extension the URDF itself
  // names.
  loader.loadMeshCb = (path, _mgr, _material, done) => {
    const gl = new GLTFLoader(manager);
    gl.setDRACOLoader(dracoLoader);
    gl.load(path, (g) => {
      g.scene.traverse((o) => { if (o.isMesh) { o.material.metalness = 0; o.material.roughness = 0.85; } });
      done(g.scene);
    }, undefined, (err) => done(null, err));
  };
  loader.load(`${MODELS_BASE}/${name}/urdf/${name}.urdf`, (robot) => {
    if (CURRENT !== name) return;  // switched away while this was loading
    current = robot;
    scene.add(robot);
    frame(robot);
    manager.onLoad = () => {
      $('#loading').classList.add('hide');
      $('#btnGo').disabled = false;
    };
    setTimeout(() => {
      $('#loading').classList.add('hide');
      $('#btnGo').disabled = false;
    }, 6000);
  }, undefined, (err) => {
    if (CURRENT !== name) return;
    $('#loading').textContent = `読み込み失敗: ${name} (この子に決めるボタン自体は使えます)`;
    $('#btnGo').disabled = false;
    console.error(err);
  });
}
</script>
</body></html>)HTML";


/// The M5StickV settings page, at /m5v -- reachable from kWebPage's own
/// "M5StickV" link (see its .m5vsec) and back again via this page's own
/// "Control" link, both plain <a> navigations (no SPA routing here: this
/// is two small pages the device serves at two paths, not one page with
/// client-side state to keep in sync between them).
///
/// Register bits, from object_detection_I2C_slave.py -- unchanged by this
/// page, only exposed:
///   reg 0x00 (control): bit0 save-one-image (one-shot, not offered here
///     -- flipping it back off itself is the M5StickV's own job, and a
///     checkbox that un-checks itself under the phone's feet is more
///     confusing than a plain toggle is worth), bit1 white LED, bit2
///     nn_en (face/general object detection), bit3 apriltag_en, bit4
///     red_en, bit5 green_en (colour blob detection), bit6 april3d_en,
///     bit7 cube_face_en.
///   reg 0xFE (speak-enable, this project's own TTS cues): bit0
///     speak_cube_en, bit1 speak_face_en, bit2 speak_apriltag_en.
/// Both default to 0x00/0x07 respectively at boot (0xFE, unlike 0x00, is
/// *not* all zero out of the box) -- see that file's own __init__. An
/// apriltag_en of 0 does not mean apriltag detection never runs at all:
/// speak_apriltag_en defaulting to 1 already triggers it (for the spoken
/// announcement), which is also why a blue box can already appear before
/// this page ever writes anything -- but bit3 is what a caller other than
/// the speak feature can rely on being on.
const char kM5vPage[] PROGMEM = R"HTML(<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>M5StickV</title>
<style>
  body { margin:0; font:15px/1.4 -apple-system,system-ui,sans-serif;
         background:#111; color:#eee; padding:14px 14px 28px;
         box-sizing:border-box; }
  h1 { font-size:17px; margin:0 0 2px; }
  a.back { color:#7ab8ff; font-size:14px; text-decoration:none; }
  #status { font-size:12px; color:#9aa; margin:10px 0 16px;
            font-variant-numeric:tabular-nums; word-break:break-all; }
  h2 { font-size:13px; color:#9aa; margin:18px 0 6px; font-weight:600; }
  label.row { display:flex; align-items:center; gap:10px; padding:9px 2px;
              border-bottom:1px solid #222; font-size:15px; }
  label.row input { width:auto; flex:0 0 auto; }
</style></head><body>
<a class="back" href="/">&larr; Control</a>
<h1>M5StickV</h1>
<div id="status">loading…</div>
<h2>Detection (register 0x00)</h2>
<div id="ctrl"></div>
<h2>Spoken announcements (register 0xFE)</h2>
<div id="speak"></div>
<script>
// Same decoder as kWebPage's own describeM5StickV() -- duplicated rather
// than shared, since this is a separate page with its own <script>. See
// that copy's comment for the byte layout and why only the first record.
const M5V_TYPE_NAMES = {
  0: '物体', 1: 'AprilTag', 2: '赤', 3: '緑',
  4: 'AprilTag3D', 5: 'AprilTag3D+色', 6: 'キューブ面', 7: 'キューブ候補',
};
const M5V_RECORD_SIZE = {0: 11, 1: 20, 2: 9, 3: 9};
function describeM5StickV(bytes) {
  if (!bytes || bytes.length === 0) return '検出なし';
  const type = bytes[0];
  const name = M5V_TYPE_NAMES[type] ?? `不明(${type})`;
  let detail = '';
  if (type === 0 && bytes.length >= 11) {
    detail = ` class${bytes[10]}`;
  } else if (type === 1 && bytes.length >= 19) {
    detail = ` #${bytes[17] | (bytes[18] << 8)}`;
  }
  const size = M5V_RECORD_SIZE[type];
  const count = size ? Math.floor(bytes.length / size) : 1;
  return count > 1 ? `${name}${detail} ×${count}` : `${name}${detail}`;
}

// [bit, label] -- order is display order, not bit order, so the more
// commonly wanted toggles (this page exists because of apriltag_en) sit
// near the top.
const CTRL_BITS = [
  [3, 'AprilTag detection'],
  [2, 'Face / object detection'],
  [4, 'Red blob detection'],
  [5, 'Green blob detection'],
  [6, 'AprilTag 3D pose'],
  [7, 'Cube face colours'],
  [1, 'White LED'],
];
const SPEAK_BITS = [
  [2, 'Speak on AprilTag'],
  [1, 'Speak on face'],
  [0, 'Speak on cube'],
];

function buildRows(container, bits, reg) {
  for (const [bit, label] of bits) {
    const row = document.createElement('label');
    row.className = 'row';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.dataset.reg = reg;
    box.dataset.bit = bit;
    row.appendChild(box);
    row.appendChild(document.createTextNode(label));
    container.appendChild(row);
  }
}
buildRows(document.getElementById('ctrl'), CTRL_BITS, 0);
buildRows(document.getElementById('speak'), SPEAK_BITS, 0xfe);

// Registers as this page last knew them -- kept so a single checkbox
// toggle can be turned into "the whole byte with just that bit flipped"
// without a round trip first, and so the next poll's own read does not
// fight a write still in flight (see applying, below).
let ctrlByte = 0, speakByte = 0;
let applying = false;

function paint() {
  for (const box of document.querySelectorAll('input[type=checkbox]')) {
    const reg = Number(box.dataset.reg), bit = Number(box.dataset.bit);
    const byte = reg === 0xfe ? speakByte : ctrlByte;
    box.checked = ((byte >> bit) & 1) === 1;
  }
}

document.getElementById('ctrl').addEventListener('change', onToggle);
document.getElementById('speak').addEventListener('change', onToggle);
async function onToggle(e) {
  const box = e.target;
  if (box.tagName !== 'INPUT') return;
  const reg = Number(box.dataset.reg), bit = Number(box.dataset.bit);
  let byte = reg === 0xfe ? speakByte : ctrlByte;
  byte = box.checked ? (byte | (1 << bit)) : (byte & ~(1 << bit));
  if (reg === 0xfe) speakByte = byte; else ctrlByte = byte;
  applying = true;
  try {
    await fetch('/m5vset', {
      method: 'POST',
      headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      body: `reg=${reg}&value=${byte}`,
    });
  } catch (e) {
    // The next poll below will show whatever actually took (or didn't) --
    // this page does not retry on its own.
  } finally {
    applying = false;
  }
}

async function poll() {
  try {
    // No "f" argument: handleCommandRequest() only ACTS on a command frame
    // when one is given, but always reports telemetry regardless -- this
    // page reads it without ever sending one, so it can never be the thing
    // that changes what the robot is doing (see kWebPage's own frame(),
    // the only place a real command belongs).
    const r = await fetch('/c', {cache: 'no-store'});
    const t = await r.json();
    if (!t.live) {
      document.getElementById('status').textContent =
        'not in POLICY mode — hold the AtomS3 button until it says POLICY';
      return;
    }
    // A write this page just sent is applied on the SAME poll cycle that
    // reads it back (see PolicyMode's own comment on why), but the two
    // still race across two separate HTTP round trips -- skip repainting
    // from a read that could be showing the byte from just before this
    // page's own most recent write.
    if (!applying) {
      ctrlByte = t.m5v_ctrl;
      speakByte = t.m5v_speak;
      paint();
    }
    document.getElementById('status').textContent = t.m5v_ok
      ? `M5StickV: ${describeM5StickV(t.m5v_data)}`
      : 'M5StickV: not answering';
  } catch (e) {
    document.getElementById('status').textContent = 'no answer from the robot';
  }
}
setInterval(poll, 1000);
poll();
</script>
</body></html>)HTML";
