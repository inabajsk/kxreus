// ESP-NOW wire protocol between a kxrl2s-series robot (AtomS3 backpack) and
// a PC-side bridge (AtomS3 or ATOM Echo on the PC's USB). The same file is
// copied verbatim into ../../pc_bridge/src/ -- keep the two identical.
//
// Every ESP-NOW packet starts with one type byte.
//
//  Reliable RCB-4 relay (unchanged from every earlier tree, so an old
//  fixed-MAC ATOM Echo bridge still works for atominterface.l):
//   0x01 DATA      [seq][bytes...]   stop-and-wait, answered by DATA_ACK
//   0x02 PING      [u32 ms]          heartbeat, answered by PONG
//   0x03 PONG      [u32 ms]
//   0x04 DATA_ACK  [seq]
//
//  Discovery / pairing (new). The bridge does not know the robot's MAC or
//  its Wi-Fi channel (the robot's channel is whatever its SoftAP or its
//  router uses), so it hops channels broadcasting PROBE; a robot hearing
//  one answers HELLO by broadcast, and the bridge then asks to PAIR.
//   0x10 PROBE     [magic 'K' '2'][ver]                    bridge -> bcast
//   0x11 HELLO     [magic 'K' '2'][ver][to_mac 6][paired][obs_dim][act_dim]
//                  [name 16, NUL padded]                    robot -> bcast
//   0x12 PAIR      [magic 'K' '2'][ver][to_mac 6]          bridge -> bcast
//   0x13 PAIR_ACK  [magic 'K' '2'][ver][to_mac 6][ok]      robot -> bcast
//   A robot accepts PAIR when it has no live peer (nothing heard from the
//   current one for PEER_STALE_MS), so two PCs cannot steal one robot from
//   each other while either is in use.
//
//  PC-side policy (new). While the PC "claims" the robot (CLAIM or ACT
//  heard within CLAIM_TIMEOUT_MS), each control step the robot sends its
//  observation and waits a few ms for the PC's action, which then replaces
//  the on-board network for that step. Same observation layout, same
//  action meaning (offset from home, times action_scale) as the on-board
//  actor -- see lib/policy_mode buildObs()/step().
//   0x20 OBS       [seq u16][flags][n][int16 obs*1000 x n]  robot -> PC
//                  flags: bit0 policy running, bit1 last step used PC action
//   0x21 ACT       [seq u16][flags][n][int16 act*1000 x n]  PC -> robot
//                  seq echoes the OBS it answers
//   0x22 CMD       [9-byte host frame, see policy_mode.h]  PC -> robot
//                  (same frame the phone page and policy_teleop.py send)
//   0x23 CLAIM     [on 0/1]                                 PC -> robot
//   0x24 STATUS    [state][running][claimed][n_obs][n_act][ok u32][miss u32]
//                  [name 16]                                robot -> PC, 5 Hz
//                  while claimed or paired
//   0x25 TELEM     [device telemetry frame, policy_mode.h]  robot -> PC
//                  reply to a CMD, like the USB/UDP replies
#pragma once
#include <stdint.h>

namespace kxrproto {
constexpr uint8_t PKT_DATA = 0x01;
constexpr uint8_t PKT_PING = 0x02;
constexpr uint8_t PKT_PONG = 0x03;
constexpr uint8_t PKT_DATA_ACK = 0x04;
constexpr uint8_t PKT_PROBE = 0x10;
constexpr uint8_t PKT_HELLO = 0x11;
constexpr uint8_t PKT_PAIR = 0x12;
constexpr uint8_t PKT_PAIR_ACK = 0x13;
constexpr uint8_t PKT_OBS = 0x20;
constexpr uint8_t PKT_ACT = 0x21;
constexpr uint8_t PKT_CMD = 0x22;
constexpr uint8_t PKT_CLAIM = 0x23;
constexpr uint8_t PKT_STATUS = 0x24;
constexpr uint8_t PKT_TELEM = 0x25;

constexpr uint8_t MAGIC0 = 'K';
constexpr uint8_t MAGIC1 = '2';
constexpr uint8_t VERSION = 1;
constexpr int NAME_LEN = 16;
constexpr float VALUE_SCALE = 1000.0f;   // obs/act fixed point
constexpr int MAX_VALUES = 120;          // 5 + 2*120 = 245 <= 250 (ESP-NOW max)
constexpr uint32_t CLAIM_TIMEOUT_MS = 300;
constexpr uint32_t PEER_STALE_MS = 3000;
}  // namespace kxrproto
