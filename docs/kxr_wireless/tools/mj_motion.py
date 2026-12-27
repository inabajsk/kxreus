#!/usr/bin/env python3
"""Play RCB-4 onboard motions (Heart-to-Heart project, emulated into
eusview/robots/kxr/<robot>.json) on the robot's MJCF in MuJoCo physics.

The RCB-4 interpolates every servo linearly between keyframes; the json holds
those frames at 50 fps (deg, eus joint order).  Here each frame becomes the
target of a position servo (kp 25 N*m/rad, kd 1, |tau| <= 0.656 N*m -- the same
servo model walking-kxr-rl trains with), so the clip shows what the real robot
should do when the phone / PC sends "call motion N".

usage: mj_motion.py <robot> <out.mp4> <motion numbers, comma sep> [--mjcf DIR] [--title TEXT]
"""
import argparse, json, os, re, subprocess, sys
import numpy as np

os.environ.setdefault("MUJOCO_GL", "egl")
import mujoco
from PIL import Image, ImageDraw, ImageFont

KXR = os.path.expanduser("~/kxreus")
ap = argparse.ArgumentParser()
ap.add_argument("robot"); ap.add_argument("out"); ap.add_argument("motions")
ap.add_argument("--mjcf", default=None)
ap.add_argument("--json", default=None)
ap.add_argument("--title", default="")
ap.add_argument("--name", default="", help="name shown in the footer (default: robot), e.g. kxrl4t-c")
ap.add_argument("--w", type=int, default=640); ap.add_argument("--h", type=int, default=480)
ap.add_argument("--fps", type=int, default=30)
ap.add_argument("--tau", type=float, default=0.656)
ap.add_argument("--kp", type=float, default=25.0)
ap.add_argument("--dist", type=float, default=0.0)
ap.add_argument("--maxsec", type=float, default=14.0, help="cut each motion after this")
ap.add_argument("--no-selfcol", action="store_true", help="old behaviour: limbs pass through each other")
a = ap.parse_args()

mjdir = a.mjcf or os.path.join(KXR, "walking-kxr-rl/robot/mjcf", a.robot)
xmlf = os.path.join(mjdir, a.robot + ".xml")
home = json.load(open(os.path.join(mjdir, "home.json")))
d = json.load(open(a.json or os.path.join(KXR, "eusview/robots/kxr", a.robot + ".json")))
jnames = [j["name"] if isinstance(j, dict) else j for j in d["joints"]]
motions = {int(m["number"]): m for m in d["motions"]}

xml = open(xmlf).read()
xml = xml.replace('meshdir="assets"', 'meshdir="%s"' % os.path.join(mjdir, "assets"))
mj_joints = re.findall(r'<joint name="([^"]+)"[^>]*type="hinge"', xml)
act = "".join('<position joint="%s" kp="%g" kv="1" forcerange="-%g %g" />' % (j, a.kp, a.tau, a.tau)
              for j in mj_joints)
xml = xml.replace("</mujoco>", "<actuator>%s</actuator></mujoco>" % act)
xml = xml.replace('<option gravity="0 0 -9.81" />',
                  '<option gravity="0 0 -9.81" timestep="0.002" />'
                  '<visual><global offwidth="1280" offheight="960"/><quality shadowsize="4096"/>'
                  '<headlight ambient="0.25 0.25 0.25" diffuse="0.45 0.45 0.45" specular="0.1 0.1 0.1"/></visual>')
floor = ('<texture name="grid" type="2d" builtin="checker" rgb1="0.78 0.8 0.83" rgb2="0.66 0.69 0.73" '
         'width="512" height="512" mark="edge" markrgb="0.6 0.62 0.66"/>'
         '<material name="grid" texture="grid" texrepeat="8 8" texuniform="true" reflectance="0.0"/>'
         '<material name="body" rgba="0.72 0.73 0.76 1" specular="0.2"/>'
         '<material name="servo" rgba="0.22 0.23 0.26 1" specular="0.4"/>')
xml = xml.replace("<asset>", "<asset>" + floor, 1)
xml = xml.replace("<worldbody>", '<worldbody><light pos="0.3 -0.5 1.5" dir="-0.2 0.3 -1" castshadow="true" diffuse="0.45 0.45 0.45"/>'
                  '<geom name="floor" type="plane" size="0 0 0.05" material="grid" contype="1" conaffinity="1" friction="0.8 0.005 0.0001"/>', 1)
# visual meshes: KXR-ish two-tone (servo cases dark, frames light) by mesh index parity is
# meaningless, so colour by geom size later; here give all visuals the light material
xml = re.sub(r'(group="2" contype="0" conaffinity="0" type="mesh")', r'\1 material="body"', xml)
# Body pairs already touching in the home pose are excluded from self-collision, as in
# training (robot_cfg.self_collision_plan): written into the XML before compiling.
if not a.no_selfcol:
  sys.path.insert(0, os.path.join(KXR, "walking-kxr-rl"))
  from kxr_rl.robot_cfg import self_collision_plan
  _bits, _excl = self_collision_plan(a.robot)
  if _excl:
    xml = xml.replace("</mujoco>", "<contact>%s</contact></mujoco>" % "".join(
      '<exclude body1="%s" body2="%s"/>' % p for p in _excl), 1)
m = mujoco.MjModel.from_xml_string(xml)
# Self-collision exactly as walking-kxr-rl trains (kxr_rl.robot_cfg.self_collision_plan):
# geoms of different limbs (and limb vs torso) collide, as real parts do.
if not a.no_selfcol:
  sys.path.insert(0, os.path.join(KXR, "walking-kxr-rl"))
  from kxr_rl.robot_cfg import self_collision_plan
  bits, excludes = self_collision_plan(a.robot)
  if excludes: print("self-collision: excluded home-pose pairs %s" % (excludes,))
  nset = 0
  for g in range(m.ngeom):
    gname = mujoco.mj_id2name(m, mujoco.mjtObj.mjOBJ_GEOM, g) or ""
    if gname in bits:
      m.geom_contype[g], m.geom_conaffinity[g] = bits[gname]
      nset += 1
  # MuJoCo's broadphase filters BODY pairs first by body_contype/body_conaffinity
  # (the OR of the body's geoms, fixed at compile time) -- refresh them too.
  m.body_contype[:] = 0; m.body_conaffinity[:] = 0
  for g in range(m.ngeom):
    m.body_contype[m.geom_bodyid[g]] |= m.geom_contype[g]
    m.body_conaffinity[m.geom_bodyid[g]] |= m.geom_conaffinity[g]
  print("self-collision: %d collision geoms in %d limb groups" % (nset, len({t for t, _ in bits.values()})))
# collision geoms (group != 2) invisible in the render, robot friction 0.8
for g in range(m.ngeom):
  if m.geom_group[g] != 2 and mujoco.mj_id2name(m, mujoco.mjtObj.mjOBJ_GEOM, g) != "floor":
    m.geom_rgba[g, 3] = 0.0
    m.geom_friction[g, 0] = 0.8
# dark servo cases: visual meshes whose bounding box is servo-sized (~ 24x36x46 mm)
for g in range(m.ngeom):
  if m.geom_group[g] == 2:
    s = np.sort(m.geom_aabb[g, 3:] * 2)
    if 0.024 < s[0] < 0.031 and 0.03 < s[1] < 0.037 and 0.031 < s[2] < 0.041:
      m.geom_matid[g] = mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_MATERIAL, "servo")
for j in mj_joints:
  jid = mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_JOINT, j)
  m.dof_armature[m.jnt_dofadr[jid]] = 0.005
  m.dof_damping[m.jnt_dofadr[jid]] = 0.02
data = mujoco.MjData(m)
floor_id = mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_GEOM, "floor")
selfc = [0, 0.0]  # self-contact count (contact x substep), deepest dist

act_of = {}
for i in range(m.nu):
  jid = m.actuator_trnid[i, 0]
  act_of[mujoco.mj_id2name(m, mujoco.mjtObj.mjOBJ_JOINT, jid)] = i
qadr = {j: m.jnt_qposadr[mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_JOINT, j)] for j in mj_joints}
missing = [j for j in jnames if j not in act_of]
if missing:
  print("joints not in MJCF (ignored):", missing)


def frames_of(num):
  f = np.array(motions[num]["frames"], dtype=float)
  fps = float(motions[num].get("fps", 50))
  n = min(len(f), int(a.maxsec * fps))
  return np.deg2rad(f[:n]), fps


def set_target(rad):
  for k, j in enumerate(jnames):
    if j in act_of:
      data.ctrl[act_of[j]] = rad[k]


seq = []
for x in a.motions.split(","):
  n, _, rep = x.partition("x")
  seq += [int(n)] * int(rep or 1)
f0, _ = frames_of(seq[0])
# start pose: first frame of the first motion, dropped from home height
for k, j in enumerate(jnames):
  if j in qadr:
    data.qpos[qadr[j]] = f0[0][k]
data.qpos[2] = home["base_height"] + 0.04
data.qpos[3:7] = home["base_quat"]
set_target(f0[0])
mujoco.mj_forward(m, data)

r = mujoco.Renderer(m, a.h, a.w)
cam = mujoco.MjvCamera()
cam.type = mujoco.mjtCamera.mjCAMERA_FREE
cam.distance = a.dist or max(0.55, 3.6 * home["base_height"])
cam.elevation = -22
cam.azimuth = 135
font = ImageFont.truetype("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", 20)
font_s = ImageFont.truetype("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc", 15)
tmp = a.out + ".frames"
os.makedirs(tmp, exist_ok=True)
for f in os.listdir(tmp):
  os.remove(os.path.join(tmp, f))
nfr = 0
look = np.array(data.qpos[:3])


def render(label):
  global nfr, look
  look = 0.9 * look + 0.1 * data.qpos[:3]
  cam.lookat[:] = [look[0], look[1], home["base_height"] * 0.8]
  r.update_scene(data, cam)
  img = Image.fromarray(r.render())
  dr = ImageDraw.Draw(img)
  dr.rectangle([0, 0, a.w, 34], fill=(20, 24, 30))
  dr.text((10, 4), label, font=font, fill=(255, 255, 255))
  dr.text((10, a.h - 24), "%s  MuJoCo physics  t=%.1fs  (position servo %.2f N·m)" % (a.name or a.robot, data.time, a.tau),
          font=font_s, fill=(40, 40, 40))
  img.save(os.path.join(tmp, "f%05d.png" % nfr))
  nfr += 1


dt = m.opt.timestep
spf = int(round(1.0 / (a.fps * dt)))
# settle 1 s
for i in range(int(1.0 / dt)):
  mujoco.mj_step(m, data)
  if i % spf == 0:
    render(a.title or "初期姿勢")
for num in seq:
  fr, fps = frames_of(num)
  name = motions[num]["name"]
  name = re.sub(r"^X\w+?_\d+_", "", name)
  label = "call motion %d : %s" % (num, name)
  T = len(fr) / fps
  steps = int(T / dt) + int(0.6 / dt)
  for i in range(steps):
    t = i * dt
    x = min(t * fps, len(fr) - 1)
    k = int(x); u = x - k
    tgt = fr[k] if k + 1 >= len(fr) else (1 - u) * fr[k] + u * fr[k + 1]
    set_target(tgt)
    mujoco.mj_step(m, data)
    for c in data.contact[:data.ncon]:
      if c.geom1 != floor_id and c.geom2 != floor_id:
        selfc[0] += 1; selfc[1] = min(selfc[1], c.dist)
    if i % spf == 0:
      render(label)
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(a.fps), "-i",
                os.path.join(tmp, "f%05d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p",
                "-crf", "22", a.out], check=True)
mid = os.path.join(tmp, "f%05d.png" % (nfr * 2 // 3))
Image.open(mid).save(a.out.replace(".mp4", ".png"))
subprocess.run(["rm", "-rf", tmp])
z = data.qpos[2]
print("%s: %d frames, final base xy=(%.3f, %.3f) z=%.3f" % (a.out, nfr, data.qpos[0], data.qpos[1], z))
print("self-contacts: %d (contact x step), deepest %.4f m" % (selfc[0], selfc[1]))
