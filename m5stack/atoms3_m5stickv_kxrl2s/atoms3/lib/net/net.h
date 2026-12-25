#ifndef NET_H
#define NET_H

#include <Arduino.h>
#include <IPAddress.h>
#include <Print.h>

#include <policy.h>      // POLICY_ACT_DIM -- this header is recompiled per robot
#include <rcb4_link.h>  // Rcb4Link::M5STICKV_MAX_READ

/// The radio, and the one link the control protocol needs over it.
///
/// This joins an access point rather than being one. A SoftAP would need no
/// infrastructure, but it takes the phone off the network it was on -- iOS
/// notices the lack of internet and starts offering to leave -- and it leaves
/// the PC unable to reach the robot and the internet at once. Joining the lab
/// AP keeps everyone on one network, which is also what makes a QR code of
/// the robot's own address useful.
///
/// Credentials live in NVS, not in this repository. `tools/wifi_setup.py`
/// writes them once over USB.
///
/// The transport is UDP, and the frames on it are exactly the ones the USB
/// link already carries -- 9 bytes in, 34 bytes out, described in
/// lib/policy_mode/policy_mode.h. UDP because the protocol is already built
/// for loss: the host repeats its command at 10 Hz and the device frees the
/// servos if it stops, so a retransmitted stale command is worse than a
/// dropped one.
namespace net {

/// Where the connection has got to.
enum class Status : uint8_t {
    /// No credentials stored; nothing to connect to.
    UNCONFIGURED,
    /// Trying.
    CONNECTING,
    /// On the network, with an address.
    CONNECTED,
    /// Tried and failed. Retried on a timer, so this is not final.
    FAILED,
    /// Broadcasting its own access point so a phone with no other way in can
    /// hand it the SSID/password of whichever network this robot is at
    /// today. See beginProvisioning().
    PROVISIONING,
    /// Broadcasting its own access point PERMANENTLY and serving the control
    /// page over it, rather than joining anyone else's network at all. For
    /// wherever this robot goes that has no Wi-Fi to join in the first
    /// place. See useOwnAccessPoint().
    STANDALONE_AP,
};

/// Read the stored credentials and start connecting, if there are any.
///
/// Returns immediately: connecting takes seconds and the control loop cannot
/// wait. Call `poll()` to make progress.
///
/// @param link  kept (by reference, not copied) for buildInfoJson()'s own
///               hardware-guess fields -- see that function's own
///               comment. The same instance main.cpp already shares with
///               every mode.
void begin(Rcb4Link& link);

/// Advance the connection state machine. Cheap; call it from the main loop.
void poll();

Status status();

/// The address the AP handed out, or 0.0.0.0.
IPAddress ip();

/// The SSID being used, or an empty string.
const char* ssid();

/// The URL a phone should open, e.g. "http://192.168.1.23". Empty until
/// connected. This is what goes in the QR code.
const char* url();

/// Store credentials and reconnect. Passing an empty ssid clears them.
///
/// "Store" means NVS, which is not encrypted: anyone holding the board can
/// read the password back out with esptool. That is the price of a robot that
/// joins the network by itself after a power cycle. See `connect()` for the
/// other side of the trade.
void configure(const char* ssid, const char* password);

/// Connect without writing anything down.
///
/// The credentials live in RAM and are gone at the next power cycle, so
/// nothing on the device can be read back. The cost is that the robot cannot
/// get onto the network on its own -- it needs a USB host to tell it, every
/// boot -- which for a machine meant to run untethered is usually the wrong
/// trade. Offered because it is sometimes the right one.
void connect(const char* ssid, const char* password);

/// Whether the current credentials came from NVS or were given at runtime.
bool credentialsStored();

/// Open this robot's own access point (no password, SSID below) and a
/// captive-portal DNS so ANY phone -- Android or iPhone, on no network at all
/// yet -- can join it and be handed a form for the SSID/password of whatever
/// Wi-Fi this robot should use here. No USB, no PC, no app: joining the AP is
/// enough for a phone's OS to pop the "sign in to network" page on its own.
///
/// Tears down any current STA connection first (this robot can be at only
/// one place on the radio at a time), which is the point when moving it to a
/// new site: call this again to reconfigure rather than needing a cable.
void beginProvisioning();

/// Leave provisioning, e.g. because it was entered by mistake. Submitting the
/// form calls configure() instead, which leaves it on its own. Also leaves
/// STANDALONE_AP, the same gesture undoing either of this device's two ways
/// of running its own access point.
void stopProvisioning();

/// Whether the setup AP above is currently up (not STANDALONE_AP -- that one
/// answers to status(), the way a normal Wi-Fi join does).
bool provisioning();

/// Stop trying to join anyone else's network and broadcast this robot's own
/// access point (see beginProvisioning()'s SSID) for good, serving the
/// control page over it directly. Persisted like configure()'s credentials
/// are, so it survives a power cycle without the button dance that reaches
/// it the first time -- the point is a robot that comes up ready to control
/// from a phone wherever it is unboxed, Wi-Fi or not.
void useOwnAccessPoint();

/// Act on one line of the text setup protocol, and print the answer.
///
///     net?                                what is stored and where it got to
///     net!                                forget the network
///     net <ssid>TAB<password>             store and connect
///     net <ssid>TAB<password>TABvolatile  connect without storing
///
/// The reply never includes the password. This is the one command anyone with
/// the cable can run, and it answers "is it on the network", not "what is the
/// key".
///
/// Lives here rather than in a mode because "is the Wi-Fi up?" is a question
/// worth being able to ask at any time -- it was answerable only in BRIDGE,
/// which is exactly the mode you are not in when you are looking at the
/// network screen and wondering.
///
/// @return true if the line was one of these.
bool handleSetupLine(const char* line, Print& out);

// ---------------------------------------------------------------------
// The page, and the task that serves it
//
// The web server runs in its own FreeRTOS task pinned to core 0, next to the
// Wi-Fi stack, while Arduino's loop() and the control loop have core 1. That
// is not tidiness: a server driven from the control loop only answers while
// that loop is running, so the page would not load unless POLICY were
// already active -- and POLICY is exactly what someone is trying to reach
// when they scan the QR code. Serving from the mode that draws the QR code
// would have had the same shape of problem one mode along.
//
// It also keeps a slow client off the control loop's clock. handleClient()
// blocks for as long as a browser takes; a control step has 33 ms.
//
// The two cores meet at exactly two places, both small and both locked: a
// telemetry snapshot the page reads, and a single pending command slot the
// control loop drains.
// ---------------------------------------------------------------------

/// Publish what the control loop is doing, for the page to display.
///
/// A snapshot rather than a live read: the server task runs whenever a
/// browser asks, which is not a moment the control loop can be interrupted to
/// be measured. One control step of staleness costs nothing on a display that
/// refreshes ten times a second.
/// @param debug  the loop's own view of why it is in the state it is in:
///               the request it last understood, how long since a host
///               spoke, frames accepted, step count, homing attempt, and
///               the latched home error. Not decoration -- a state machine
///               that flaps between two states cannot be diagnosed from the
///               outside by watching it flap.
/// A snapshot of what the control loop is doing.
struct Telemetry {
    uint8_t state;
    float vx;
    float wz;
    uint32_t loop_us;
    uint32_t errors;
    uint32_t overruns;
    uint32_t draw_us;
    uint32_t updated_ms;
    /// Gravity in the root frame -- the same vector buildObs() feeds the
    /// policy as projected_gravity, published unconditionally (not just
    /// while running) so a phone can draw an attitude indicator regardless
    /// of state. A unit vector; [0,0,-1] is level.
    float gravity[3];
    /// How many of the two arrays below are real servos (see PolicyMode's
    /// own g_servo_count): a joint with no wired servo -- the head/gripper
    /// joints on some of these robots -- is never included, so this can be
    /// smaller than POLICY_ACT_DIM. Both arrays are in the same fixed order
    /// as /info's own "servoIds" (see setServoIds()), set once at startup
    /// and never repeated here since it never changes at runtime.
    uint8_t servo_count;
    /// The pulse last read back from the board for each real servo (RCB-4's
    /// own native position unit -- see Rcb4Link::PULSE_NEUTRAL/DEG_TO_PULSE
    /// -- not degrees or radians), and the target writeJointTargets() asked
    /// of that same joint on the same control step, in radians (an offset
    /// from home, before the pulse conversion). Only ever fresh while
    /// PolicyMode::step() is actually running (RUNNING/HOLDING) -- see
    /// sendTelemetry()'s own comment on why this does not add a second
    /// hardware read for the other states, the same reasoning gravity's
    /// caching already relies on. kWebPage's FieldLog is what actually
    /// persists these, for a later training run to compare "what the policy
    /// wanted" against "what the hardware did" per joint, not just in
    /// aggregate (see also last_gravity_root_'s own comment on why this
    /// kind of caching exists at all).
    uint16_t servo_pulse[POLICY_ACT_DIM];
    float joint_target_rad[POLICY_ACT_DIM];

    /// The M5StickV I2C bridge's last poll (see setM5StickVTelemetry(),
    /// called from PolicyMode's own periodic poll -- deliberately not every
    /// control step, since this is a separate I2C bus an operator only
    /// glances at, not a value the policy itself needs). m5stickv_ok is
    /// whether that I2C address answered at all (Wire's own
    /// endTransmission() == 0) -- distinct from m5stickv_len being 0, which
    /// is a real answer saying "nothing detected right now".
    bool m5stickv_ok;
    uint8_t m5stickv_len;
    uint8_t m5stickv_data[Rcb4Link::M5STICKV_MAX_READ];
    /// The control register (reg 0x00: bit2 nn_en, bit3 apriltag_en, bit4
    /// red_en, bit5 green_en, bit6 april3d_en, bit7 cube_face_en -- see
    /// kM5vPage's own comment) and the speak-enable register (reg 0xFE:
    /// bit0 speak_cube_en, bit1 speak_face_en, bit2 speak_apriltag_en),
    /// read back each poll so the settings page shows what this M5StickV
    /// actually has right now, not merely what was last asked for.
    uint8_t m5stickv_ctrl;
    uint8_t m5stickv_speak_ctrl;
};

struct Debug {
    uint8_t request;
    /// Which actor is loaded, and where a transition has got to. Without
    /// these, "did the policy change?" cannot be answered from outside --
    /// which is exactly the question a hand that judders after a sit raises.
    uint8_t actor;
    uint8_t sequence_step;
    uint32_t quiet_ms;
    uint32_t host_frames;
    uint32_t step;
    uint8_t homing_attempt;
    int16_t home_err;
};
void setTelemetry(uint8_t state, float vx, float wz, uint32_t loop_us,
                  uint32_t errors, uint32_t overruns, uint32_t draw_us,
                  const Debug& debug, const float* gravity,
                  const uint16_t* servo_pulse, const float* joint_target_rad,
                  uint8_t servo_count);

/// Called once, from PolicyMode::enter() right after buildServoOrder(): the
/// real servo ids, in the fixed order every Telemetry's servo_pulse /
/// joint_target_rad line up with. Reported by /info (fetched once by
/// kWebPage on load) rather than repeated in Telemetry, since -- unlike
/// those two -- this never changes at runtime.
void setServoIds(const uint8_t* ids, uint8_t count);

/// Publishes one M5StickV poll (see Telemetry's own m5stickv_ok/
/// m5stickv_len/m5stickv_data/m5stickv_ctrl/m5stickv_speak_ctrl). Separate
/// from setTelemetry() because it runs on its own, much slower cadence
/// (PolicyMode's periodic poll, not every control step -- an I2C
/// transaction here is not something the control loop's own timing budget
/// should ever pay for).
void setM5StickVTelemetry(bool ok, const uint8_t* data, uint8_t len,
                          uint8_t ctrl, uint8_t speak_ctrl);

/// The phone's M5StickV settings page (kM5vPage) asking to flip a
/// register -- handed to PolicyMode's own poll to actually perform (see
/// Rcb4Link::writeM5StickVReg()), the same reasoning as every other
/// radio/hardware request in this file that is set here and consumed
/// elsewhere rather than acted on by the task that received it.
void requestM5StickVWrite(uint8_t reg_addr, uint8_t value);

/// Consumed by PolicyMode's poll once per cycle: true (and both out
/// params filled) if a write was waiting, false (and neither touched) if
/// not. Clears the request either way it returns true, so the same write
/// is never applied twice.
bool takeM5StickVWrite(uint8_t* reg_addr, uint8_t* value);

/// The phone's policy page asking to run a different actor (compiled-in,
/// or "uploaded" -- see policy::finishUpload()) -- from net.cpp's own
/// /actor handler. Queued exactly like requestM5StickVWrite() above, but
/// consumed on a different task: see takeActorSelect()'s own comment for
/// why.
void requestActorSelect(uint8_t index);

/// Consumed by PolicyMode's own control-loop task (core 1), NOT its draw
/// task, unlike takeM5StickVWrite(): policy::select() rewrites exactly
/// the weight/bias pointers run() reads every control step, so it must
/// run on run()'s own core, and only when nothing is calling run()
/// concurrently -- PolicyMode::loop() only actually applies this while
/// State::IDLE, dropping it otherwise (see that call site's own comment).
/// True (and *index filled) if a request was waiting; clears it either
/// way, so the same request is never applied twice.
bool takeActorSelect(uint8_t* index);

/// The phone's candidate-picker page (kWebPage's Phase-3 UI, fetching
/// /info's own "candidates" and previewing each in the GitHub Pages
/// URDF viewer) confirming which of the five compiled-in robots this
/// unit actually is -- from net.cpp's own /robot handler. Queued exactly
/// like requestActorSelect() above, since setRobotId() writes NVS and
/// this unit restarts right after: neither is safe to do from whichever
/// task answered the HTTP request (see https_server.cpp's own handler,
/// which runs on PsychicHttp's task, not this one).
void requestRobotSelect(policy::RobotId id);

/// Consumed from the main Arduino loop() (not any Mode's own loop(),
/// unlike takeActorSelect() above): switching identity has to work
/// regardless of which mode is current, the same way RobotSelectMode's
/// own button does. True (and *id filled) if a request was waiting;
/// clears it either way, so the same request is never applied twice.
bool takeRobotSelect(policy::RobotId* id);

/// Take one waiting command frame, from UDP or from the page.
///
/// @param frame  where to put it.
/// @param len    its length; a datagram of any other size is dropped, since
///               the protocol has exactly one inbound frame size.
/// @return true if a frame was copied out.
bool receiveCommand(uint8_t* frame, size_t len);

/// Whether the last command came over UDP, and so wants a UDP answer. A
/// command from the page was answered by the server task already.
bool lastCommandWasUdp();

/// Send a telemetry frame back to whoever last sent a UDP command.
///
/// Deliberately not a broadcast: the reply goes to the address and port the
/// last command came from, so the device never has to be told where its
/// operator is.
void send(const uint8_t* frame, size_t len);

/// Whether a command has arrived over UDP recently enough to answer.
bool hasPeer();

/// Whether the phone's own control page is currently open and polling --
/// true within a few polls of its last GET /c, false once it has closed
/// the tab or lost its own network path here. /c is what the page's
/// tick() sends ten times a second for as long as it is open, whether or
/// not the operator's thumb is actually doing anything, so this is a
/// direct "is a phone here" signal -- see BridgeMode's own PHONE lamp,
/// which is the reason this exists (it needed a phone-liveness question
/// to answer, the same way EspNowLink::isLinkUp() answers one for the
/// PC-side ATOM Echo).
bool phoneActive();

/// GET /info's own body -- shared by the plain WebServer (net.cpp's own
/// handleInfoRequest()) and the HTTPS server (lib/https_server), which
/// both serve the same phone page and so must answer this the same way.
/// Deliberately never touches the RCB-4's own UART -- see
/// buildCandidatesJson()'s own comment for why that lives elsewhere.
String buildInfoJson();

/// GET /candidates's own body -- same sharing reason as buildInfoJson()
/// above, but its OWN request rather than a field there: this is the
/// ONLY thing on either server that reads the RCB-4's own UART outside
/// of whichever mode is actually driving it, and it must stay reachable
/// from exactly one deliberate place (/robots) rather than riding along
/// on /info, which ordinary phone traffic (every page load, every
/// upload/save/delete) hits constantly. See net.cpp's own
/// buildCandidatesJson() for the incident that made this its own
/// endpoint.
String buildCandidatesJson();

/// GET /manifest.json's own body -- same sharing reason as buildInfoJson()
/// above. A Web App Manifest naming THIS unit specifically (built from
/// robotName(), not a static string baked into kWebPage's own PROGMEM --
/// see that file's own top comment on why nothing there is templated per
/// robot), so "Add to Home Screen" (Android/Chrome's own route to it --
/// see kWebPage's own <head> comment for iOS Safari's separate one) offers
/// a name already worth keeping, no typing needed, just confirming it.
String buildManifestJson();

/// Large enough for GET /c's own reply (see buildCommandJson()) at its
/// biggest: the fixed fields plus two POLICY_ACT_DIM-long arrays (pulse,
/// target) and the M5StickV detection bytes -- sized here, once, so both
/// servers that call it agree on how big a buffer to give it.
constexpr size_t COMMAND_JSON_MAX =
        480 + POLICY_ACT_DIM * 24 + Rcb4Link::M5STICKV_MAX_READ * 4;  // +60: "pc"

/// GET /c's own body: applies `hex` (COMMAND_SIZE*2 hex chars, or nullptr
/// for none -- the page's own periodic poll often has nothing new to
/// send) as a command frame exactly the way the USB/UDP paths do, then
/// reports telemetry. Also marks this instant as "a phone asked" (see
/// phoneActive()) regardless of whether `hex` parsed -- even a malformed
/// frame still proves a phone is there. Writes into `out` (at least
/// COMMAND_JSON_MAX bytes) rather than returning a String: called from
/// PsychicHttp's own response-building path in lib/https_server, which
/// wants a plain buffer, not one more copy through String.
void buildCommandJson(const char* hex, char* out, size_t out_cap);

/// Whether the control loop has published telemetry recently.
///
/// False means nothing is reading commands -- the AtomS3 is not in POLICY
/// mode -- which the page then says out loud instead of looking broken.
bool policyLive();

/// Read back the last published telemetry.
///
/// For the display, which draws the control loop's screen from core 0 for the
/// same reason the server does: repainting this panel costs 16.5 ms, measured,
/// against a 33 ms control period, and it was being paid by the loop four
/// times a second.
Telemetry telemetry();

/// Read back the last published debug snapshot -- host_frames in particular
/// is the one number that tells "nothing is being asked to move" (device
/// idle, waiting) apart from "commands are not reaching this device at all"
/// (it stays at 0 no matter what a phone or PC does).
Debug debugInfo();

/// A short word for `status()`, shared so more than one mode's screen can
/// show the same word for the same state -- see PolicyMode::draw() and
/// StatusMode::drawInfo(), which used to keep separate copies of this
/// switch.
const char* statusLabel(Status status);

}  // namespace net

#endif  // NET_H
