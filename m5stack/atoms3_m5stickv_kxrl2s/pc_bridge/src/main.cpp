// PC-side ESP-NOW bridge for the kxrl2s series (AtomS3 or ATOM Echo/Lite
// plugged into the PC). Wire format: kxr_espnow_proto.h (shared with the
// robot's lib/espnow_link).
//
// What it does
//  * Finds the robot by itself: hops Wi-Fi channels 1..13 broadcasting
//    PROBE until a kxrl2s robot answers HELLO, then PAIRs with it. Neither
//    side needs the other's MAC, and the robot may be on any channel (its
//    own SoftAP, or the router it joined for the phone page).
//  * RAW mode (power-on default): USB bytes <-> the robot's RCB-4 relay,
//    exactly like the old fixed-MAC ATOM Echo bridge -- atominterface.l
//    opens this port and talks RCB-4 as before.
//  * FRAMED mode (tools/pc_policy.py): entered when the host writes the
//    magic C0 'K' 'X' 'P' 'C' '1' C0. USB then carries SLIP frames
//    [type][payload]: robot packets OBS/STATUS/TELEM/DATA are passed up,
//    ACT/CMD/CLAIM/DATA down, plus bridge control (see the H_* / B_* codes
//    below). Leaves FRAMED on frame 0x9F or 5 s of USB silence.
#include <Arduino.h>
#include <Adafruit_NeoPixel.h>
#include <WiFi.h>
#include <esp_now.h>
#include <esp_wifi.h>
#include <string.h>

#include "kxr_espnow_proto.h"

using namespace kxrproto;

#ifndef USB_BAUD
#define USB_BAUD 500000
#endif

namespace {

// host -> bridge control frames
constexpr uint8_t H_SCAN = 0x90;    // [auto 0/1][name prefix...]
constexpr uint8_t H_PAIR = 0x91;    // [mac 6]
constexpr uint8_t H_UNPAIR = 0x92;
constexpr uint8_t H_STATUS = 0x93;
constexpr uint8_t H_EXIT = 0x9F;
// bridge -> host frames
constexpr uint8_t B_STATUS = 0x80;  // [mode][state][channel][mac 6][name 16]
constexpr uint8_t B_FOUND = 0x81;   // [mac 6][channel][paired][obs][act][name 16]
constexpr uint8_t B_PAIRED = 0x82;  // [mac 6][channel][ok]
constexpr uint8_t B_LOG = 0x83;     // text

const uint8_t kBroadcast[6] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};
const uint8_t kMagic[7] = {0xC0, 'K', 'X', 'P', 'C', '1', 0xC0};
constexpr uint32_t HOP_MS = 90;
constexpr uint32_t HEARTBEAT_MS = 300;
constexpr uint32_t LINK_LOST_MS = 2000;
constexpr uint32_t FRAMED_IDLE_MS = 5000;
constexpr uint32_t ACK_TIMEOUT_MS = 25;
constexpr int ACK_MAX_RETRY = 30;
constexpr size_t MAX_CHUNK = 240;

enum class State : uint8_t { SCANNING = 0, PAIRING = 1, LINKED = 2, IDLE = 3 };
State g_state = State::SCANNING;
bool g_framed = false;
bool g_auto = true;
char g_prefix[NAME_LEN + 1] = "kxrl2s";
uint8_t g_channel = 1;
uint8_t g_robot[6] = {0};
char g_robot_name[NAME_LEN + 1] = "";
uint8_t g_my_mac[6];
uint32_t g_hop_ms = 0, g_last_recv_ms = 0, g_last_send_ms = 0, g_pair_ms = 0;
uint32_t g_usb_ms = 0;
uint8_t g_skip[6] = {0};
uint32_t g_skip_until = 0;

Adafruit_NeoPixel g_led(1, LED_PIN, NEO_GRB + NEO_KHZ800);

// ---- packets from the Wi-Fi task, drained by loop() -------------------
struct Packet {
    uint8_t mac[6];
    uint8_t len;
    uint8_t data[250];
};
constexpr int QLEN = 12;
Packet g_q[QLEN];
volatile int g_qh = 0, g_qt = 0;

// reliable relay (DATA) state
uint8_t g_tx_seq = 0;
int32_t g_last_rx_seq = -1;
volatile uint8_t g_acked_seq = 0xFF;
volatile bool g_have_ack = false;

void onRecv(const uint8_t* mac, const uint8_t* data, int len) {
    if (len < 1 || len > 250) return;
    if (data[0] == PKT_DATA_ACK && len == 2) {  // handled right here
        g_acked_seq = data[1];
        g_have_ack = true;
        return;
    }
    const int next = (g_qh + 1) % QLEN;
    if (next == g_qt) return;  // full: drop (latest-wins traffic anyway)
    memcpy(g_q[g_qh].mac, mac, 6);
    g_q[g_qh].len = len;
    memcpy(g_q[g_qh].data, data, len);
    g_qh = next;
}
void onSent(const uint8_t*, esp_now_send_status_t) {}

// ---- USB framing ---------------------------------------------------------
void slipSend(uint8_t type, const uint8_t* p, size_t n) {
    uint8_t out[2 * 256 + 4];
    size_t k = 0;
    out[k++] = 0xC0;
    auto put = [&](uint8_t b) {
        if (b == 0xC0) { out[k++] = 0xDB; out[k++] = 0xDC; }
        else if (b == 0xDB) { out[k++] = 0xDB; out[k++] = 0xDD; }
        else out[k++] = b;
    };
    put(type);
    for (size_t i = 0; i < n; i++) put(p[i]);
    out[k++] = 0xC0;
    Serial.write(out, k);
}
void logf(const char* fmt, ...) {
    if (!g_framed) return;
    char buf[120];
    va_list ap;
    va_start(ap, fmt);
    const int n = vsnprintf(buf, sizeof(buf), fmt, ap);
    va_end(ap);
    slipSend(B_LOG, reinterpret_cast<uint8_t*>(buf), n < 0 ? 0 : n);
}

void led(uint8_t r, uint8_t g, uint8_t b) {
    static uint32_t last = 0xFFFFFFFF;
    const uint32_t c = g_led.Color(r, g, b);
    if (c == last) return;
    last = c;
    g_led.setPixelColor(0, c);
    g_led.show();
}

// ---- radio ---------------------------------------------------------------
void setChannel(uint8_t ch) {
    g_channel = ch;
    esp_wifi_set_channel(ch, WIFI_SECOND_CHAN_NONE);
}
void addPeer(const uint8_t* mac, uint8_t ch) {
    esp_now_peer_info_t p = {};
    memcpy(p.peer_addr, mac, 6);
    p.channel = ch;
    p.ifidx = WIFI_IF_STA;
    p.encrypt = false;
    if (esp_now_is_peer_exist(mac)) esp_now_mod_peer(&p);
    else esp_now_add_peer(&p);
}
void sendRobot(const uint8_t* p, size_t n) {
    esp_now_send(g_robot, p, n);
    g_last_send_ms = millis();
}
void sendProbe() {
    uint8_t p[4] = {PKT_PROBE, MAGIC0, MAGIC1, VERSION};
    addPeer(kBroadcast, g_channel);
    esp_now_send(kBroadcast, p, 4);
}
void sendPair(const uint8_t* mac) {
    uint8_t p[10] = {PKT_PAIR, MAGIC0, MAGIC1, VERSION};
    memcpy(p + 4, mac, 6);
    addPeer(kBroadcast, g_channel);
    esp_now_send(kBroadcast, p, 10);
}
void sendStatus() {
    uint8_t p[9 + NAME_LEN] = {g_framed ? (uint8_t)1 : (uint8_t)0,
                               static_cast<uint8_t>(g_state), g_channel};
    memcpy(p + 3, g_robot, 6);
    strncpy(reinterpret_cast<char*>(p + 9), g_robot_name, NAME_LEN);
    slipSend(B_STATUS, p, sizeof(p));
}
void startScan() {
    if (g_state == State::LINKED || g_state == State::PAIRING) {
        if (esp_now_is_peer_exist(g_robot)) esp_now_del_peer(g_robot);
    }
    memset(g_robot, 0, 6);
    g_robot_name[0] = 0;
    g_state = State::SCANNING;
    g_hop_ms = 0;
}

// Reliable relay of RCB-4 bytes, same stop-and-wait as the robot side.
void sendData(const uint8_t* data, size_t len) {
    if (g_state != State::LINKED) return;
    size_t off = 0;
    while (off < len) {
        const size_t n = min(MAX_CHUNK, len - off);
        uint8_t pkt[2 + MAX_CHUNK];
        const uint8_t seq = g_tx_seq;
        pkt[0] = PKT_DATA;
        pkt[1] = seq;
        memcpy(pkt + 2, data + off, n);
        bool acked = false;
        for (int a = 0; a < ACK_MAX_RETRY && !acked; a++) {
            g_have_ack = false;
            sendRobot(pkt, n + 2);
            const uint32_t t0 = millis();
            while (millis() - t0 < ACK_TIMEOUT_MS) {
                if (g_have_ack && g_acked_seq == seq) { acked = true; break; }
                delay(1);
            }
        }
        g_tx_seq++;
        off += n;
    }
}

// ---- robot packets -------------------------------------------------------
void handlePacket(const Packet& pk) {
    const uint8_t* d = pk.data;
    const int len = pk.len;
    const uint8_t t = d[0];
    const bool magic = len >= 10 && d[1] == MAGIC0 && d[2] == MAGIC1 &&
                       d[3] == VERSION && memcmp(d + 4, g_my_mac, 6) == 0;
    if (t == PKT_HELLO && magic && len >= 13 + NAME_LEN) {
        char name[NAME_LEN + 1] = {0};
        memcpy(name, d + 13, NAME_LEN);
        if (g_framed) {
            uint8_t f[10 + NAME_LEN];
            memcpy(f, pk.mac, 6);
            f[6] = g_channel; f[7] = d[10]; f[8] = d[11]; f[9] = d[12];
            memcpy(f + 10, d + 13, NAME_LEN);
            slipSend(B_FOUND, f, sizeof(f));
        }
        const bool skipped = millis() < g_skip_until && memcmp(g_skip, pk.mac, 6) == 0;
        if (g_state == State::SCANNING && g_auto && !skipped &&
            strncmp(name, g_prefix, strlen(g_prefix)) == 0) {
            memcpy(g_robot, pk.mac, 6);
            strncpy(g_robot_name, name, NAME_LEN);
            g_state = State::PAIRING;
            g_pair_ms = millis();
            sendPair(g_robot);
        }
        return;
    }
    if (t == PKT_PAIR_ACK && magic && len >= 11) {
        if (g_state != State::PAIRING || memcmp(pk.mac, g_robot, 6) != 0) return;
        const bool ok = d[10] != 0;
        if (g_framed) {
            uint8_t f[8];
            memcpy(f, pk.mac, 6); f[6] = g_channel; f[7] = ok;
            slipSend(B_PAIRED, f, sizeof(f));
        }
        if (ok) {
            addPeer(g_robot, g_channel);
            g_state = State::LINKED;
            g_last_recv_ms = millis();
            g_last_rx_seq = -1;
            logf("paired %s on ch %u", g_robot_name, g_channel);
        } else {
            memcpy(g_skip, g_robot, 6);       // in use by another PC
            g_skip_until = millis() + 5000;
            startScan();
        }
        return;
    }
    if (g_state != State::LINKED || memcmp(pk.mac, g_robot, 6) != 0) return;
    g_last_recv_ms = millis();
    if (t == PKT_DATA && len > 2) {
        const uint8_t seq = d[1];
        uint8_t ack[2] = {PKT_DATA_ACK, seq};
        sendRobot(ack, 2);
        if ((int32_t)seq != g_last_rx_seq) {
            g_last_rx_seq = seq;
            if (g_framed) slipSend(PKT_DATA, d + 2, len - 2);
            else Serial.write(d + 2, len - 2);
        }
    } else if (t == PKT_PING && len == 5) {
        uint8_t pong[5];
        memcpy(pong, d, 5);
        pong[0] = PKT_PONG;
        sendRobot(pong, 5);
    } else if (t == PKT_OBS || t == PKT_STATUS || t == PKT_TELEM) {
        if (g_framed) slipSend(t, d + 1, len - 1);
    }
}

// ---- host frames (FRAMED mode) ------------------------------------------
void handleFrame(const uint8_t* f, size_t n) {
    if (n < 1) return;
    const uint8_t t = f[0];
    switch (t) {
        case PKT_DATA: sendData(f + 1, n - 1); break;
        case PKT_ACT: case PKT_CMD: case PKT_CLAIM:
            if (g_state == State::LINKED) sendRobot(f, n);
            break;
        case H_SCAN:
            g_auto = n >= 2 ? f[1] != 0 : true;
            memset(g_prefix, 0, sizeof(g_prefix));
            if (n > 2) memcpy(g_prefix, f + 2, min((size_t)NAME_LEN, n - 2));
            startScan();
            break;
        case H_PAIR:
            if (n >= 7) {
                startScan();
                g_auto = false;
                memcpy(g_robot, f + 1, 6);
                g_state = State::PAIRING;   // hop until it answers on some channel
                g_pair_ms = 0;
            }
            break;
        case H_UNPAIR: startScan(); g_auto = false; g_state = State::IDLE; break;
        case H_STATUS: sendStatus(); break;
        case H_EXIT: g_framed = false; break;
    }
}

uint8_t g_frame[600];
size_t g_flen = 0;
bool g_esc = false;

void readFramed() {
    while (Serial.available()) {
        const uint8_t b = Serial.read();
        g_usb_ms = millis();
        if (b == 0xC0) {
            if (g_flen > 0) handleFrame(g_frame, g_flen);
            g_flen = 0; g_esc = false;
            continue;
        }
        if (g_esc) { b == 0xDC ? g_frame[g_flen++] = 0xC0 : g_frame[g_flen++] = 0xDB; g_esc = false; }
        else if (b == 0xDB) g_esc = true;
        else g_frame[g_flen++] = b;
        if (g_flen >= sizeof(g_frame)) g_flen = 0;
    }
    if (millis() - g_usb_ms > FRAMED_IDLE_MS) g_framed = false;
}

void readRaw() {
    uint8_t buf[MAX_CHUNK];
    size_t n = 0;
    // A batch starting with C0 may be the FRAMED magic (an RCB-4 command's
    // first byte is its length, never 0xC0): give it a moment to arrive.
    if (Serial.available() && Serial.peek() == 0xC0) {
        const uint32_t t0 = millis();
        while (Serial.available() < (int)sizeof(kMagic) && millis() - t0 < 20) delay(1);
        if (Serial.available() >= (int)sizeof(kMagic)) {
            uint8_t m[sizeof(kMagic)];
            Serial.readBytes(m, sizeof(m));
            if (memcmp(m, kMagic, sizeof(m)) == 0) {
                g_framed = true;
                g_usb_ms = millis();
                g_flen = 0;
                sendStatus();
                return;
            }
            memcpy(buf, m, sizeof(m));
            n = sizeof(m);
        }
    }
    while (Serial.available() && n < sizeof(buf)) buf[n++] = Serial.read();
    if (n > 0) sendData(buf, n);
}

}  // namespace

void setup() {
    Serial.setRxBufferSize(2048);
    Serial.begin(USB_BAUD);
    g_led.begin();
    led(20, 0, 0);
    WiFi.mode(WIFI_STA);
    WiFi.disconnect();
    esp_wifi_set_ps(WIFI_PS_NONE);
    esp_wifi_get_mac(WIFI_IF_STA, g_my_mac);
    esp_now_init();
    esp_now_register_recv_cb(onRecv);
    esp_now_register_send_cb(onSent);
    setChannel(1);
}

void loop() {
    if (g_framed) readFramed();
    else readRaw();

    while (g_qt != g_qh) {
        handlePacket(g_q[g_qt]);
        g_qt = (g_qt + 1) % QLEN;
    }

    const uint32_t now = millis();
    switch (g_state) {
        case State::SCANNING:
        case State::PAIRING:
            // PAIRING with g_pair_ms == 0: asked by the host for one MAC,
            // channel unknown -- keep hopping, PAIR on every channel.
            if (g_state == State::PAIRING && g_pair_ms != 0) {
                if (now - g_pair_ms > 300) startScan();  // no PAIR_ACK
                break;
            }
            if (now - g_hop_ms > HOP_MS) {
                g_hop_ms = now;
                setChannel(g_channel % 13 + 1);
                if (g_state == State::PAIRING) sendPair(g_robot);
                else sendProbe();
            }
            led(20, 0, 0);
            break;
        case State::LINKED:
            if (now - g_last_recv_ms > LINK_LOST_MS) {
                logf("link lost");
                if (g_auto) startScan(); else { uint8_t keep[6]; memcpy(keep, g_robot, 6); startScan(); memcpy(g_robot, keep, 6); g_state = State::PAIRING; g_pair_ms = 0; }
                break;
            }
            if (now - g_last_send_ms > HEARTBEAT_MS) {
                uint8_t ping[5] = {PKT_PING};
                memcpy(ping + 1, &now, 4);
                sendRobot(ping, 5);
            }
            led(0, 20, 0);
            break;
        case State::IDLE:
            led(0, 0, 20);
            break;
    }
}
