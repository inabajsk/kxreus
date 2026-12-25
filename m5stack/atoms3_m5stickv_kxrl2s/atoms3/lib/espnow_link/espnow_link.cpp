#include "espnow_link.h"

#include <WiFi.h>
#include <esp_now.h>
#include <esp_wifi.h>
#include <string.h>

#include "kxr_espnow_proto.h"
#include "pc_mac.h"

// See espnow_link.h for what this is, and kxr_espnow_proto.h for the wire
// format. The kxrl2s tree adds two things to the plain RCB-4 relay every
// earlier tree had: discovery/pairing with any PC-side bridge (no MAC
// baked in on either side, any Wi-Fi channel), and the PC-policy packets.

namespace EspNowLink {
namespace {

using namespace kxrproto;

constexpr size_t MAX_CHUNK = 240;
constexpr uint32_t HEARTBEAT_MS = 300;
constexpr uint32_t LINK_TIMEOUT_MS = 1000;
constexpr uint32_t ACK_TIMEOUT_MS = 25;
constexpr int ACK_MAX_RETRY = 30;
constexpr uint32_t STATUS_PERIOD_MS = 200;

const uint8_t kBroadcast[6] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};
uint8_t g_peer_mac[6] = PC_MAC_BYTES;   // legacy fixed bridge until a PAIR
bool g_have_peer = false;               // a peer is registered with esp-now
wifi_interface_t g_ifidx = WIFI_IF_AP;  // interface the peers are bound to
uint8_t g_my_mac[6] = {0};     // STA MAC
uint8_t g_my_ap_mac[6] = {0};  // AP MAC (= what peers see in AP mode)

char g_name[NAME_LEN + 1] = "kxrl2s";
uint8_t g_obs_dim = 0, g_act_dim = 0;

// ---- reliable relay state (unchanged protocol) --------------------------
constexpr size_t RX_BUF_SIZE = 1024;
volatile uint8_t g_rx_buf[RX_BUF_SIZE];
volatile size_t g_rx_head = 0;
volatile size_t g_rx_tail = 0;

void rxPush(const uint8_t* data, size_t len) {
    for (size_t i = 0; i < len; i++) {
        const size_t next = (g_rx_head + 1) % RX_BUF_SIZE;
        if (next == g_rx_tail) break;
        g_rx_buf[g_rx_head] = data[i];
        g_rx_head = next;
    }
}

volatile uint32_t g_last_recv_ms = 0;
uint32_t g_last_send_activity_ms = 0;
volatile uint32_t g_last_data_ms = 0;
uint8_t g_tx_seq = 0;
int32_t g_last_processed_seq = -1;
volatile uint8_t g_last_acked_seq = 0xFF;
volatile bool g_have_ack = false;

// ---- pairing state ------------------------------------------------------
// A PAIR heard in the Wi-Fi task is only recorded there; the peer swap
// (esp_now_del_peer/add_peer) happens in poll(), on the loop task.
volatile bool g_pair_pending = false;
uint8_t g_pair_mac[6];
volatile bool g_hello_pending = false;
uint8_t g_hello_to[6];
volatile bool g_pair_ack_pending = false;
uint32_t g_paired_at_ms = 0;
bool g_paired = false;  // paired by discovery (vs. the legacy pc_mac.h)

// ---- PC policy state ----------------------------------------------------
volatile uint32_t g_claim_ms = 0;
volatile bool g_claim_on = false;
volatile bool g_act_ready = false;
volatile uint16_t g_act_seq = 0;
volatile uint8_t g_act_n = 0;
int16_t g_act_buf[MAX_VALUES];
volatile bool g_cmd_ready = false;
uint8_t g_cmd_buf[16];
PcStats g_stats = {};
uint8_t g_robot_state = 0;
bool g_robot_running = false;
uint32_t g_last_status_ms = 0;
uint32_t g_obs_sent_us = 0;

bool macIsZero(const uint8_t* m) {
    for (int i = 0; i < 6; i++) if (m[i] != 0 && m[i] != 0xFF) return false;
    return true;
}

bool magicOk(const uint8_t* d, int len, int need) {
    return len >= need && d[1] == MAGIC0 && d[2] == MAGIC1 && d[3] == VERSION;
}

bool peerLive() { return millis() - g_last_recv_ms < PEER_STALE_MS; }

void onDataRecv(const uint8_t* mac, const uint8_t* data, int len) {
    if (!mac || len < 1) return;
    const uint8_t type = data[0];

    // Discovery traffic comes from any bridge, peer or not.
    if (type == PKT_PROBE && magicOk(data, len, 4)) {
        memcpy(g_hello_to, mac, 6);
        g_hello_pending = true;
        return;
    }
    if (type == PKT_PAIR && magicOk(data, len, 10)) {
        if (memcmp(data + 4, g_my_mac, 6) != 0 &&
            memcmp(data + 4, g_my_ap_mac, 6) != 0) return;  // for another robot
        const bool same = g_have_peer && memcmp(mac, g_peer_mac, 6) == 0;
        if (same || !peerLive() || macIsZero(g_peer_mac)) {
            memcpy(g_pair_mac, mac, 6);
            g_pair_pending = true;
        }
        g_pair_ack_pending = true;  // poll() answers ok/refused
        memcpy(g_hello_to, mac, 6);
        return;
    }

    if (!g_have_peer || memcmp(mac, g_peer_mac, 6) != 0) return;
    g_last_recv_ms = millis();

    if (type == PKT_DATA && len > 2) {
        const uint8_t seq = data[1];
        g_last_data_ms = g_last_recv_ms;
        uint8_t ack[2] = {PKT_DATA_ACK, seq};
        esp_now_send(g_peer_mac, ack, 2);
        if (static_cast<int32_t>(seq) != g_last_processed_seq) {
            rxPush(data + 2, static_cast<size_t>(len - 2));
            g_last_processed_seq = seq;
        }
    } else if (type == PKT_DATA_ACK && len == 2) {
        g_last_acked_seq = data[1];
        g_have_ack = true;
    } else if (type == PKT_PING && len == 5) {
        uint8_t pong[5];
        pong[0] = PKT_PONG;
        memcpy(pong + 1, data + 1, 4);
        esp_now_send(g_peer_mac, pong, 5);
    } else if (type == PKT_ACT && len >= 5) {
        const uint8_t n = data[4];
        if (n > MAX_VALUES || len < 5 + 2 * n) return;
        memcpy(g_act_buf, data + 5, 2 * n);
        g_act_n = n;
        g_act_seq = static_cast<uint16_t>(data[1] | (data[2] << 8));
        g_act_ready = true;
        g_claim_ms = g_last_recv_ms;
        g_claim_on = true;
    } else if (type == PKT_CLAIM && len >= 2) {
        g_claim_on = data[1] != 0;
        g_claim_ms = g_last_recv_ms;
    } else if (type == PKT_CMD && len >= 2 && len - 1 <= (int)sizeof(g_cmd_buf)) {
        memcpy(g_cmd_buf, data + 1, len - 1);
        g_cmd_ready = true;
    }
}

void onDataSent(const uint8_t*, esp_now_send_status_t) {}

wifi_interface_t currentIf() {
    // ESP-NOW peers are bound to an interface, and the interface must be up:
    // net.cpp runs WIFI_STA once joined to a router and WIFI_AP (or AP_STA)
    // when it is its own access point. Channel 0 = "whatever that interface
    // is on now", so neither side has to agree on a fixed channel.
    const wifi_mode_t m = WiFi.getMode();
    return (m == WIFI_MODE_STA || m == WIFI_MODE_APSTA) ? WIFI_IF_STA : WIFI_IF_AP;
}

void addPeer(const uint8_t* mac) {
    esp_now_peer_info_t peer = {};
    memcpy(peer.peer_addr, mac, 6);
    peer.channel = 0;
    peer.encrypt = false;
    peer.ifidx = g_ifidx;
    if (esp_now_is_peer_exist(mac)) esp_now_mod_peer(&peer);
    else esp_now_add_peer(&peer);
}

void refreshPeers() {
    const wifi_interface_t want = currentIf();
    if (want == g_ifidx && esp_now_is_peer_exist(kBroadcast)) return;
    g_ifidx = want;
    addPeer(kBroadcast);
    if (g_have_peer) addPeer(g_peer_mac);
}

void sendHello() {
    uint8_t p[11 + 3 + NAME_LEN] = {PKT_HELLO, MAGIC0, MAGIC1, VERSION};
    memcpy(p + 4, g_hello_to, 6);
    p[10] = (g_paired && peerLive()) ? 1 : 0;
    p[11] = g_obs_dim;
    p[12] = g_act_dim;
    strncpy(reinterpret_cast<char*>(p + 13), g_name, NAME_LEN);
    esp_now_send(kBroadcast, p, 13 + NAME_LEN);
}

void sendStatus() {
    uint8_t p[14 + NAME_LEN + 2] = {PKT_STATUS};
    p[1] = g_robot_state;
    p[2] = g_robot_running ? 1 : 0;
    p[3] = pcClaimed() ? 1 : 0;
    p[4] = g_obs_dim;
    p[5] = g_act_dim;
    memcpy(p + 6, &g_stats.act_ok, 4);
    memcpy(p + 10, &g_stats.act_miss, 4);
    strncpy(reinterpret_cast<char*>(p + 14), g_name, NAME_LEN);
    esp_now_send(g_peer_mac, p, 14 + NAME_LEN);
}

}  // namespace

void begin() {
    if (WiFi.getMode() == WIFI_OFF) {
        WiFi.mode(WIFI_AP_STA);
        delay(100);
    }
    esp_wifi_get_mac(WIFI_IF_STA, g_my_mac);
    esp_wifi_get_mac(WIFI_IF_AP, g_my_ap_mac);
    esp_now_init();
    esp_now_register_send_cb(onDataSent);
    esp_now_register_recv_cb(onDataRecv);
    g_ifidx = currentIf();
    addPeer(kBroadcast);
    // A fixed bridge MAC in pc_mac.h still works (all-zero = none): the old
    // ATOM Echo bridges know this robot's MAC and never send PROBE/PAIR.
    if (!macIsZero(g_peer_mac)) {
        addPeer(g_peer_mac);
        g_have_peer = true;
    }
}

void setIdentity(const char* name, uint8_t obs_dim, uint8_t act_dim) {
    strncpy(g_name, name, NAME_LEN);
    g_name[NAME_LEN] = 0;
    g_obs_dim = obs_dim;
    g_act_dim = act_dim;
}

void poll() {
    refreshPeers();
    if (g_pair_pending) {
        g_pair_pending = false;
        if (g_have_peer && memcmp(g_peer_mac, g_pair_mac, 6) != 0) {
            esp_now_del_peer(g_peer_mac);
        }
        memcpy(g_peer_mac, g_pair_mac, 6);
        addPeer(g_peer_mac);
        g_have_peer = true;
        g_paired = true;
        g_paired_at_ms = millis();
        g_last_recv_ms = millis();
        g_last_processed_seq = -1;
    }
    if (g_pair_ack_pending) {
        g_pair_ack_pending = false;
        const bool ok = g_have_peer && memcmp(g_peer_mac, g_hello_to, 6) == 0;
        uint8_t p[11] = {PKT_PAIR_ACK, MAGIC0, MAGIC1, VERSION};
        memcpy(p + 4, g_hello_to, 6);
        p[10] = ok ? 1 : 0;
        esp_now_send(kBroadcast, p, sizeof(p));
    }
    if (g_hello_pending) {
        g_hello_pending = false;
        sendHello();
    }
    if (!g_have_peer) return;
    const uint32_t now = millis();
    if (g_paired && now - g_last_status_ms > STATUS_PERIOD_MS && peerLive()) {
        g_last_status_ms = now;
        sendStatus();
        g_last_send_activity_ms = now;
    } else if (now - g_last_send_activity_ms > HEARTBEAT_MS) {
        uint8_t packet[5];
        packet[0] = PKT_PING;
        memcpy(packet + 1, &now, 4);
        esp_now_send(g_peer_mac, packet, sizeof(packet));
        g_last_send_activity_ms = now;
    }
}

bool isLinkUp() { return g_have_peer && millis() - g_last_recv_ms < LINK_TIMEOUT_MS; }

bool isDataActive() {
    constexpr uint32_t DATA_ACTIVE_MS = 400;
    return millis() - g_last_data_ms < DATA_ACTIVE_MS;
}

bool paired() { return g_paired && peerLive(); }

const uint8_t* peerMac() { return g_peer_mac; }

int available() {
    return static_cast<int>((g_rx_head + RX_BUF_SIZE - g_rx_tail) % RX_BUF_SIZE);
}

int read() {
    if (g_rx_tail == g_rx_head) return -1;
    const uint8_t b = g_rx_buf[g_rx_tail];
    g_rx_tail = (g_rx_tail + 1) % RX_BUF_SIZE;
    return b;
}

void write(const uint8_t* data, size_t len) {
    if (!g_have_peer) return;
    size_t offset = 0;
    while (offset < len) {
        const size_t n = min(MAX_CHUNK, len - offset);
        uint8_t packet[2 + MAX_CHUNK];
        const uint8_t seq = g_tx_seq;
        packet[0] = PKT_DATA;
        packet[1] = seq;
        memcpy(packet + 2, data + offset, n);
        bool acked = false;
        for (int attempt = 0; attempt < ACK_MAX_RETRY && !acked; attempt++) {
            g_have_ack = false;
            esp_now_send(g_peer_mac, packet, n + 2);
            const uint32_t wait_start = millis();
            while (millis() - wait_start < ACK_TIMEOUT_MS) {
                if (g_have_ack && g_last_acked_seq == seq) {
                    acked = true;
                    break;
                }
                delay(1);
            }
        }
        g_tx_seq = static_cast<uint8_t>(g_tx_seq + 1);
        offset += n;
    }
    g_last_send_activity_ms = millis();
    g_last_data_ms = g_last_send_activity_ms;
}

// ---- PC policy ------------------------------------------------------------

bool pcClaimed() {
    return g_have_peer && g_claim_on && millis() - g_claim_ms < CLAIM_TIMEOUT_MS;
}

void setRobotState(uint8_t state, bool running) {
    g_robot_state = state;
    g_robot_running = running;
}

void sendObs(uint16_t seq, const float* obs, size_t n, uint8_t flags) {
    if (!g_have_peer || n > (size_t)MAX_VALUES) return;
    uint8_t p[5 + 2 * MAX_VALUES];
    p[0] = PKT_OBS;
    p[1] = seq & 0xFF;
    p[2] = seq >> 8;
    p[3] = flags;
    p[4] = static_cast<uint8_t>(n);
    for (size_t i = 0; i < n; i++) {
        float v = obs[i] * VALUE_SCALE;
        v = v > 32767.0f ? 32767.0f : (v < -32767.0f ? -32767.0f : v);
        const int16_t q = static_cast<int16_t>(lrintf(v));
        memcpy(p + 5 + 2 * i, &q, 2);
    }
    g_act_ready = false;
    g_obs_sent_us = micros();
    esp_now_send(g_peer_mac, p, 5 + 2 * n);
    g_stats.obs_sent++;
    g_last_send_activity_ms = millis();
}

bool waitAct(uint16_t seq, float* act, size_t n, uint32_t timeout_ms) {
    const uint32_t start = millis();
    for (;;) {
        if (g_act_ready) {
            if (g_act_seq == seq && g_act_n == n) {
                for (size_t i = 0; i < n; i++) act[i] = g_act_buf[i] / VALUE_SCALE;
                g_act_ready = false;
                const uint32_t rtt = micros() - g_obs_sent_us;
                g_stats.rtt_us = g_stats.rtt_us == 0 ? rtt : (g_stats.rtt_us * 7 + rtt) / 8;
                g_stats.act_ok++;
                return true;
            }
            g_act_ready = false;  // answer to an older OBS: keep waiting
            g_stats.act_late++;
        }
        if (millis() - start >= timeout_ms) break;
        delayMicroseconds(200);
    }
    g_stats.act_miss++;
    return false;
}

bool takeHostFrame(uint8_t* frame, size_t len) {
    if (!g_cmd_ready) return false;
    memcpy(frame, g_cmd_buf, len < sizeof(g_cmd_buf) ? len : sizeof(g_cmd_buf));
    g_cmd_ready = false;
    return true;
}

void sendTelemetry(const uint8_t* frame, size_t len) {
    if (!g_have_peer || len > 240) return;
    uint8_t p[1 + 240];
    p[0] = PKT_TELEM;
    memcpy(p + 1, frame, len);
    esp_now_send(g_peer_mac, p, len + 1);
}

const PcStats& stats() { return g_stats; }

}  // namespace EspNowLink
