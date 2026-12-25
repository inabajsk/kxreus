#ifndef ESPNOW_LINK_H
#define ESPNOW_LINK_H

#include <Arduino.h>

/// ESP-NOW link to a PC-side ATOM Echo, carrying the exact same RCB-4 byte
/// stream BridgeMode already relays over USB Serial.
///
/// This reuses, byte-for-byte, the protocol already proven working in
/// ~/kxreus/atom/s3_echo_bridge (atom_echo_voice_cmd_pc.ino's RCB-4-relay
/// half, and atoms3_simple_robot.ino's own receiving side): PKT_DATA
/// carries a sequence number and is stop-and-wait ACKed, because ESP-NOW's
/// own physical-layer retry alone was measured losing bytes under a heavy,
/// continuous burst (RCB-4 ROM motion-table reads/writes) -- and the RCB-4
/// UART byte stream cannot tolerate even one dropped byte before its own
/// framing desyncs. PKT_PING/PKT_PONG is a heartbeat, used only to know
/// whether the peer is currently reachable (isLinkUp()), not for data.
///
/// What this is FOR: reaching this robot from kxreus/atominterface.l
/// without a USB cable to it -- a PC-side ATOM Echo, plugged into the PC
/// over its own USB-serial port, relays atominterface.l's RCB-4 byte
/// stream over ESP-NOW instead. BridgeMode treats bytes arriving here
/// exactly like bytes from Serial (see its own HostSource), so
/// atominterface.l's `:com-open` needs no change beyond pointing at the
/// ATOM Echo's tty instead of this board's.
///
/// Channel: pinned to a fixed constant (see the .cpp), matching net.cpp's
/// own WiFi.softAP() default channel -- this robot's only WiFi mode so far
/// (STANDALONE_AP/provisioning). If this robot ever joins a real WiFi
/// router instead, that connection's own channel would need to be
/// threaded through here, and to the PC-side ATOM Echo (which has no other
/// way to learn it) -- not yet done; this first version assumes AP mode.
/// kxrl2s tree: the bridge is found, not configured. See
/// kxr_espnow_proto.h -- a PC-side bridge (../../pc_bridge, AtomS3 or ATOM
/// Echo) hops Wi-Fi channels broadcasting PROBE, this robot answers on
/// whatever channel its SoftAP or router connection uses, and the bridge
/// PAIRs. On top of the RCB-4 relay that adds the PC-policy packets: while
/// the PC claims the robot, PolicyMode sends each step's observation and
/// runs the action the PC answers with (see policy_mode.cpp step()).
namespace EspNowLink {

void begin();
/// Name ("kxrl2s", "kxrl2s-xx") and policy shape advertised in HELLO/STATUS.
void setIdentity(const char* name, uint8_t obs_dim, uint8_t act_dim);
/// Pairing, peer interface refresh, heartbeat/STATUS. Call every loop.
void poll();
bool isLinkUp();
bool isDataActive();
/// Paired by discovery with a live bridge.
bool paired();
const uint8_t* peerMac();
/// RCB-4 relay byte stream (unchanged).
int available();
int read();
void write(const uint8_t* data, size_t len);

// ---- PC-side policy ------------------------------------------------------
struct PcStats {
    uint32_t obs_sent, act_ok, act_late, act_miss;
    uint32_t rtt_us;  // smoothed OBS -> ACT round trip
};
/// The PC asked to run the policy (CLAIM/ACT heard within CLAIM_TIMEOUT_MS).
bool pcClaimed();
/// Reported to the PC in STATUS (PolicyMode::State, policy running).
void setRobotState(uint8_t state, bool running);
void sendObs(uint16_t seq, const float* obs, size_t n, uint8_t flags);
/// Wait up to timeout_ms for the ACT answering `seq`; false on timeout.
bool waitAct(uint16_t seq, float* act, size_t n, uint32_t timeout_ms);
/// A 9-byte host command frame the PC sent (CMD), if any.
bool takeHostFrame(uint8_t* frame, size_t len);
/// Telemetry reply to the PC (TELEM).
void sendTelemetry(const uint8_t* frame, size_t len);
const PcStats& stats();

}  // namespace EspNowLink

#endif  // ESPNOW_LINK_H
