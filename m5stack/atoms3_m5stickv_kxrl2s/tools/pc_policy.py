#!/usr/bin/env python3
"""Run a kxrl2s-series walking policy on the PC, through the ESP-NOW bridge.

    uv run --with pyserial --with numpy --with onnxruntime \\
        tools/pc_policy.py --port /dev/ttyACM0 --policy spec/kxrl2s/kxrl2s_walk_omni_v1.onnx

The bridge (../pc_bridge, an AtomS3 or ATOM Echo on this PC's USB) finds the
robot by itself. This script switches it to FRAMED mode, claims the robot,
and from then on the robot sends its observation every control step (50 Hz)
and runs the action this script answers with, instead of its own on-board
network. Everything else stays on the robot: servo I/O, IMU, gait phase,
homing, joint limits, and -- unless --cmd is given -- the walking command,
which still comes from the phone page's stick. So the phone keeps working as
the controller while the network itself runs here.

  --policy X.onnx    trained actor exported by walking-kxr-rl
                     (tools/export_onnx_from_pt.py), or
  --policy X.bin     an M5 upload .bin (tools/export_policy_upload.py;
                     the same files as downloadable_policies/)
  --cmd VX VY WZ     drive from here instead of the phone (m/s, m/s, rad/s):
                     sends RISE then RUN with this command at 10 Hz
  --scan PREFIX      pair with the first robot whose name starts with PREFIX
                     (default: the bridge's own auto-pair, "kxrl2s")
  --pair MAC         pair with exactly this robot (aa:bb:cc:dd:ee:ff)
  --dry              do not claim: just show what the robot reports

The robot falls back to its on-board policy by itself if this script stops
answering for 100 ms (5 steps), and releases the PC claim 300 ms after the
last CLAIM/ACT -- so Ctrl-C (or a pulled cable) hands control back safely.
"""
import argparse, struct, sys, time

import numpy as np

# ---- protocol (atoms3/lib/espnow_link/kxr_espnow_proto.h) ----------------
PKT_DATA, PKT_OBS, PKT_ACT, PKT_CMD, PKT_CLAIM, PKT_STATUS, PKT_TELEM = 0x01, 0x20, 0x21, 0x22, 0x23, 0x24, 0x25
H_SCAN, H_PAIR, H_UNPAIR, H_STATUS, H_EXIT = 0x90, 0x91, 0x92, 0x93, 0x9F
B_STATUS, B_FOUND, B_PAIRED, B_LOG = 0x80, 0x81, 0x82, 0x83
MAGIC = bytes([0xC0]) + b"KXPC1" + bytes([0xC0])
SCALE = 1000.0
STATES = {0: "IDLE", 1: "RUNNING", 2: "HOLDING", 3: "FAULT", 4: "HOMING", 5: "SEQUENCE", 6: "MOTION"}
BRIDGE_STATES = ["SCANNING", "PAIRING", "LINKED", "IDLE"]
REQ = {"FREE": 0, "RUN": 1, "HOLD": 2, "RISE": 3, "SIT": 4}


def slip(type_, payload=b""):
    body = bytes([type_]) + bytes(payload)
    return b"\xC0" + body.replace(b"\xDB", b"\xDB\xDD").replace(b"\xC0", b"\xDB\xDC") + b"\xC0"


class SlipReader:
    def __init__(self):
        self.buf, self.esc = bytearray(), False

    def feed(self, data):
        out = []
        for b in data:
            if b == 0xC0:
                if self.buf:
                    out.append(bytes(self.buf))
                self.buf, self.esc = bytearray(), False
            elif self.esc:
                self.buf.append(0xC0 if b == 0xDC else 0xDB)
                self.esc = False
            elif b == 0xDB:
                self.esc = True
            else:
                self.buf.append(b)
        return out


def host_frame(req, vx=0.0, vy=0.0, wz=0.0, use_imu=True):
    """The 9-byte frame policy_teleop.py and the phone page send."""
    f = bytearray([0xA5, req | (0 if use_imu else 0x80)])
    f += struct.pack("<hhh", *(int(round(v * 1000)) for v in (vx, vy, wz)))
    f.append(sum(f) & 0xFF)
    return bytes(f)


# ---- policies -------------------------------------------------------------
class OnnxPolicy:
    def __init__(self, path):
        import onnxruntime as ort
        self.s = ort.InferenceSession(path, providers=["CPUExecutionProvider"])
        self.inp = self.s.get_inputs()[0].name
        self.obs_dim = self.s.get_inputs()[0].shape[-1]
        self.act_dim = self.s.get_outputs()[0].shape[-1]

    def __call__(self, obs):
        return self.s.run(None, {self.inp: obs[None].astype(np.float32)})[0][0]


class BinPolicy:
    """M5 upload format: mean, inv_std (f32), w/b scales, int16 layers; ELU MLP."""

    def __init__(self, path, sizes):
        buf = open(path, "rb").read()
        L, obs = len(sizes) - 1, sizes[0]
        p = 0

        def take(n, dt):
            nonlocal p
            v = np.frombuffer(buf, dtype=dt, count=n, offset=p)
            p += v.nbytes
            return v
        self.mean, self.inv = take(obs, "<f4"), take(obs, "<f4")
        ws, bs = take(L, "<f4"), take(L, "<f4")
        self.layers = []
        for k in range(L):
            i, o = sizes[k], sizes[k + 1]
            w = take(o * i, "<i2").astype(np.float32).reshape(o, i) * ws[k]
            b = take(o, "<i2").astype(np.float32) * bs[k]
            self.layers.append((w, b))
        if p != len(buf):
            sys.exit(f"{path}: {len(buf)} bytes, expected {p} for layers {sizes}")
        self.obs_dim, self.act_dim = sizes[0], sizes[-1]

    def __call__(self, obs):
        x = (obs - self.mean) * self.inv
        for k, (w, b) in enumerate(self.layers):
            x = w @ x + b
            if k + 1 < len(self.layers):
                x = np.where(x > 0, x, np.expm1(np.minimum(x, 0)))
        return x


# ---- main -----------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--port", default="/dev/ttyACM0")
    ap.add_argument("--baud", type=int, default=500000)
    ap.add_argument("--policy", required=False)
    ap.add_argument("--layers", default="101,256,128,64,30", help="for a .bin policy")
    ap.add_argument("--cmd", type=float, nargs=3, metavar=("VX", "VY", "WZ"))
    ap.add_argument("--scan", metavar="PREFIX")
    ap.add_argument("--pair", metavar="MAC")
    ap.add_argument("--dry", action="store_true")
    ap.add_argument("--seconds", type=float, default=0, help="stop after this long (0 = until Ctrl-C)")
    a = ap.parse_args()

    import serial
    pol = None
    if a.policy:
        pol = OnnxPolicy(a.policy) if a.policy.endswith(".onnx") else \
            BinPolicy(a.policy, [int(x) for x in a.layers.split(",")])
        print(f"policy {a.policy}: obs {pol.obs_dim} -> act {pol.act_dim}")
    elif not a.dry:
        sys.exit("--policy is required unless --dry")

    ser = serial.Serial(a.port, a.baud, timeout=0)
    time.sleep(0.1)
    ser.reset_input_buffer()
    ser.write(MAGIC)
    rd = SlipReader()
    if a.pair:
        ser.write(slip(H_PAIR, bytes(int(x, 16) for x in a.pair.split(":"))))
    elif a.scan is not None:
        ser.write(slip(H_SCAN, b"\x01" + a.scan.encode()))
    ser.write(slip(H_STATUS))

    t0 = last_claim = last_cmd = last_print = time.monotonic()
    linked = False
    n_obs = n_act = 0
    lat = []
    robot = {}
    rise_sent = False
    try:
        while not a.seconds or time.monotonic() - t0 < a.seconds:
            data = ser.read(4096)
            for f in rd.feed(data):
                t, p = f[0], f[1:]
                if t == B_STATUS and len(p) >= 9:
                    st = BRIDGE_STATES[p[1]] if p[1] < 4 else p[1]
                    name = p[9:25].rstrip(b"\0").decode(errors="replace")
                    linked = p[1] == 2
                    print(f"bridge: {st} ch {p[2]} robot {p[3:9].hex(':')} {name}")
                elif t == B_FOUND and len(p) >= 26:
                    print(f"found {p[10:26].rstrip(b'\0').decode(errors='replace')} {p[0:6].hex(':')}"
                          f" ch {p[6]} paired-elsewhere {p[7]} obs {p[8]} act {p[9]}")
                elif t == B_PAIRED and len(p) >= 8:
                    linked = bool(p[7])
                    print(f"pair {p[0:6].hex(':')} ch {p[6]}: {'ok' if p[7] else 'refused (in use)'}")
                elif t == B_LOG:
                    print("bridge:", p.decode(errors="replace"))
                elif t == PKT_STATUS and len(p) >= 13:
                    linked = True
                    robot = dict(state=STATES.get(p[0], p[0]), running=p[1], claimed=p[2], obs=p[3], act=p[4],
                                 ok=struct.unpack_from("<I", p, 5)[0], miss=struct.unpack_from("<I", p, 9)[0],
                                 name=p[13:29].rstrip(b"\0").decode(errors="replace"))
                    if pol and (robot["obs"], robot["act"]) != (pol.obs_dim, pol.act_dim):
                        sys.exit(f"robot {robot['name']} wants obs {robot['obs']}/act {robot['act']},"
                                 f" policy is {pol.obs_dim}/{pol.act_dim}")
                elif t == PKT_OBS and len(p) >= 4:
                    seq, flags, n = struct.unpack_from("<HBB", p)
                    obs = np.frombuffer(p, "<i2", n, 4).astype(np.float32) / SCALE
                    n_obs += 1
                    if pol and not a.dry:
                        tc = time.perf_counter()
                        act = np.clip(pol(obs), -32.0, 32.0)
                        q = np.round(act * SCALE).astype("<i2")
                        ser.write(slip(PKT_ACT, struct.pack("<HBB", seq, 0, len(q)) + q.tobytes()))
                        lat.append(time.perf_counter() - tc)
                        n_act += 1
            now = time.monotonic()
            if linked and not a.dry and now - last_claim > 0.1:
                ser.write(slip(PKT_CLAIM, b"\x01"))
                last_claim = now
            if linked and a.cmd and now - last_cmd > 0.1:
                if not rise_sent:
                    ser.write(slip(PKT_CMD, host_frame(REQ["RISE"])))
                    rise_sent, rise_t = True, now
                elif now - rise_t > 3.0:
                    ser.write(slip(PKT_CMD, host_frame(REQ["RUN"], *a.cmd)))
                last_cmd = now
            if now - last_print > 1.0:
                ms = 1000 * float(np.mean(lat)) if lat else 0
                print(f"obs {n_obs}/s act {n_act}/s infer {ms:.2f} ms | robot {robot}")
                n_obs = n_act = 0
                lat.clear()
                last_print = now
            if not data:
                time.sleep(0.0005)
    except KeyboardInterrupt:
        pass
    finally:
        ser.write(slip(PKT_CLAIM, b"\x00"))
        if a.cmd:
            ser.write(slip(PKT_CMD, host_frame(REQ["HOLD"])))
        ser.write(slip(H_EXIT))
        ser.flush()
        ser.close()
        print("released")


if __name__ == "__main__":
    main()
