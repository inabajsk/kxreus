#!/usr/bin/env python3
"""方策で歩かせた記録 (omni_eval の *_qpos.json) を、eus2mujoco.l で書き出した MJCF で MuJoCo で再生し、
  見た目 | MuJoCo の当たり判定（凸包）と MuJoCo が見つけた接触点
を横に並べた動画にする。運動学的な再生（各コマの関節角・胴の位置と向きを与えて mj_forward）。

当たり判定は学習と同じ規則（walking-kxr-rl robot_cfg.self_collision_plan）:
  胴の子ごとの部位（腕・脚・頭）に分け、同じ部位の中どうしは当てない。床とは当てる。
  立ち姿勢 (home.json の joint_pos) で 0.5 mm より深く重なる体の組は外す。
接触点: 赤 = 床、黄 = 自己衝突。自己衝突で 1 mm より深く食い込んだ geom は赤く塗る。

URDF も同じように再生できる（--urdf R.urdf --meshdir meshes）。MuJoCo で URDF を読み、胴に自由関節を足し、
<visual> を group 2（接触なし）、<collision> を group 3 にする。

usage: render_walk.py (--xml R.xml | --urdf R.urdf --meshdir meshes) --home home.json --qpos X_qpos.json --out R.mp4 [--name R] [--json R.json]
"""
import argparse, json, os, re, subprocess, tempfile
import numpy as np
os.environ.setdefault("MUJOCO_GL", "egl")
import mujoco
from PIL import Image, ImageDraw, ImageFont

ap = argparse.ArgumentParser()
ap.add_argument("--xml", default=None); ap.add_argument("--urdf", default=None); ap.add_argument("--meshdir", default=None)
ap.add_argument("--home", required=True); ap.add_argument("--qpos", required=True)
ap.add_argument("--out", required=True); ap.add_argument("--name", default=""); ap.add_argument("--json", default=None)
ap.add_argument("--w", type=int, default=560); ap.add_argument("--h", type=int, default=480)
ap.add_argument("--maxsec", type=float, default=24.0)
a = ap.parse_args()
FONT = ImageFont.truetype("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", 20)
FONT_S = ImageFont.truetype("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", 16)
PAL = np.array([[0.55, 0.68, 0.85], [0.62, 0.80, 0.66], [0.85, 0.72, 0.55], [0.74, 0.62, 0.86], [0.58, 0.80, 0.84], [0.86, 0.62, 0.66]])
Q = json.load(open(a.qpos)); H = json.load(open(a.home))
fps = Q.get("fps", 25); frames = Q["frames"][: int(a.maxsec * fps)]
jn = [j.split("/")[-1] for j in Q["joints"]]
gname = lambda m, g: mujoco.mj_id2name(m, mujoco.mjtObj.mjOBJ_GEOM, g) or ""
bname = lambda m, b: mujoco.mj_id2name(m, mujoco.mjtObj.mjOBJ_BODY, b) or ""

def load_spec():
  """MJCF ならそのまま。URDF なら MuJoCo で読み、胴に自由関節を足し、当たり判定の geom に _collision の名前を付ける"""
  if a.xml: return mujoco.MjSpec.from_file(a.xml)
  src = open(a.urdf).read()
  ext = '<mujoco><compiler meshdir="%s" discardvisual="false" balanceinertia="true" strippath="true" fusestatic="false"/></mujoco>' % os.path.abspath(a.meshdir)
  src = re.sub(r"(<robot[^>]*>)", r"\1" + ext, src, count=1)
  with tempfile.NamedTemporaryFile("w", suffix=".urdf", delete=False) as f: f.write(src); tmp = f.name
  spec = mujoco.MjSpec.from_file(tmp); os.unlink(tmp)
  spec.worldbody.first_body().add_freejoint()
  nc = nv = 0
  for g in spec.geoms:
    if g.contype or g.conaffinity:   # URDF の <collision>
      g.name = "%s_collision%d" % (g.parent.name, nc); g.group = 3; nc += 1
    else:                            # URDF の <visual>
      g.name = "%s_visual%d" % (g.parent.name, nv); g.group = 2; nv += 1
  return spec

def build(excludes):
  spec = load_spec()
  # 部位ごとのビット: 床 = 1、胴 = 1<<20、胴の子 k の部位 = 1<<(k+1)
  bodies = {b.name: b for b in spec.bodies}
  root = spec.worldbody.first_body()
  limb = {}
  for k, ch in enumerate(root.bodies):
    stack = [ch]
    while stack:
      b = stack.pop(); limb[b.name] = 1 << (k + 1); stack.extend(b.bodies)
  allbits = 0
  for v in limb.values(): allbits |= v
  TORSO = 1 << 20
  for g in spec.geoms:
    if "_collision" not in g.name:
      g.contype = 0; g.conaffinity = 0; continue
    bit = limb.get(g.parent.name, TORSO)
    g.contype = bit; g.conaffinity = 1 | TORSO | (allbits & ~bit) if bit != TORSO else 1 | allbits
  for b1, b2 in excludes: spec.add_exclude(bodyname1=b1, bodyname2=b2)
  spec.add_texture(name="sky", type=mujoco.mjtTexture.mjTEXTURE_SKYBOX, builtin=mujoco.mjtBuiltin.mjBUILTIN_GRADIENT,
                   rgb1=[0.97, 0.98, 1.0], rgb2=[0.86, 0.9, 0.95], width=64, height=64)
  spec.worldbody.add_geom(name="floor", type=mujoco.mjtGeom.mjGEOM_PLANE, size=[4, 4, 0.1], rgba=[0.80, 0.83, 0.87, 1],
                          contype=1, conaffinity=allbits | TORSO, group=0)
  spec.worldbody.add_light(pos=[0, 0, 3], dir=[0.3, 0.2, -1], type=mujoco.mjtLightType.mjLIGHT_DIRECTIONAL,
                           diffuse=[0.5, 0.5, 0.5], specular=[0.05, 0.05, 0.05], castshadow=False)
  m = spec.compile(); d = mujoco.MjData(m)
  m.vis.headlight.ambient[:] = [0.45] * 3; m.vis.headlight.diffuse[:] = [0.4] * 3; m.vis.headlight.specular[:] = [0.05] * 3
  m.vis.scale.contactwidth = 0.15; m.vis.scale.contactheight = 0.04
  return m, d

def set_q(m, d, qadr, pos, quat, q):
  d.qpos[:] = 0; d.qpos[0:3] = pos; d.qpos[3:7] = quat
  for k, v in q.items():
    if k in qadr: d.qpos[qadr[k]] = v
  mujoco.mj_forward(m, d)

def qadr_of(m):
  return {mujoco.mj_id2name(m, mujoco.mjtObj.mjOBJ_JOINT, j): m.jnt_qposadr[j]
          for j in range(m.njnt) if m.jnt_type[j] != mujoco.mjtJoint.mjJNT_FREE}

floor_of = lambda m: mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_GEOM, "floor")
# 1 回目: 立ち姿勢で重なる組を見つける（床から離して）
m, d = build([]); qa = qadr_of(m)
set_q(m, d, qa, np.array([0, 0, 1.0]), np.array([1, 0, 0, 0]), dict(H.get("joint_pos") or {}))
fl = floor_of(m)
excl = sorted({tuple(sorted((bname(m, m.geom_bodyid[c.geom1]), bname(m, m.geom_bodyid[c.geom2]))))
               for c in d.contact[: d.ncon] if c.dist < -0.0005 and fl not in (c.geom1, c.geom2)})
m, d = build(excl); qa = qadr_of(m); fl = floor_of(m)
coll = [g for g in range(m.ngeom) if "_collision" in gname(m, g)]
vis = [g for g in range(m.ngeom) if "_visual" in gname(m, g)]
base = {g: np.r_[PAL[k % len(PAL)], 0.7] for k, g in enumerate(coll)}   # 少し透かして接触点を見せる

rv = mujoco.Renderer(m, a.h, a.w); rc = mujoco.Renderer(m, a.h, a.w)
cam = mujoco.MjvCamera(); cam.type = mujoco.mjtCamera.mjCAMERA_FREE
# m.stat.extent は床の板まで入るので使わない。立ち姿勢の体の広がりから距離を決める
set_q(m, d, qa, np.zeros(3), np.array([1, 0, 0, 0]), dict(H.get("joint_pos") or {}))
size = max(0.12, float(np.max(np.linalg.norm(d.xpos[1:] - d.xpos[1], axis=1))) * 2.0)
cam.azimuth = 135; cam.elevation = -12; cam.distance = 2.6 * size
st_size = size
m.vis.scale.contactwidth = 0.06 * size / 0.25; m.vis.scale.contactheight = 0.015 * size / 0.25
ov = mujoco.MjvOption(); ov.geomgroup[:] = 0; ov.geomgroup[0] = 1; ov.geomgroup[2] = 1
oc = mujoco.MjvOption(); oc.geomgroup[:] = 0; oc.geomgroup[0] = 1; oc.geomgroup[3] = 1
oc.flags[mujoco.mjtVisFlag.mjVIS_CONVEXHULL] = 1
W = a.w * 2; HH = a.h + 80
ff = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{HH}", "-r", str(fps), "-i", "-",
                       "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "25", "-movflags", "+faststart", a.out], stdin=subprocess.PIPE)
st = {"name": a.name, "frames": len(frames), "ncoll": len(coll), "excluded_pairs": len(excl),
      "floor_contacts_mean": 0.0, "self_contact_frames": 0, "self_pen_frames": 0, "self_pairs": {}}
for i, f in enumerate(frames):
  set_q(m, d, qa, np.array(f["pos"]), np.array(f["quat"]), dict(zip(jn, f["q"])))
  nfl = nself = npen = 0
  for g, c in base.items(): m.geom_rgba[g] = c
  for c in d.contact[: d.ncon]:
    if fl in (c.geom1, c.geom2): nfl += 1; continue
    nself += 1
    if c.dist < -0.001:
      npen += 1; m.geom_rgba[c.geom1] = m.geom_rgba[c.geom2] = [0.9, 0.12, 0.1, 1]
      k = "|".join(sorted((bname(m, m.geom_bodyid[c.geom1]), bname(m, m.geom_bodyid[c.geom2]))))
      st["self_pairs"][k] = st["self_pairs"].get(k, 0) + 1
  st["floor_contacts_mean"] += nfl / len(frames); st["self_contact_frames"] += nself > 0; st["self_pen_frames"] += npen > 0
  cam.lookat[:] = d.xpos[1]
  rv.update_scene(d, camera=cam, scene_option=ov); iv = rv.render()
  rc.update_scene(d, camera=cam, scene_option=oc)
  # MuJoCo が見つけた接触点を球で描き足す: 床 = 赤、自己衝突 = 黄
  sc = rc.scene
  for c in d.contact[: d.ncon]:
    if sc.ngeom >= sc.maxgeom: break
    col = [0.95, 0.1, 0.08, 1] if fl in (c.geom1, c.geom2) else [1.0, 0.85, 0.0, 1]
    mujoco.mjv_initGeom(sc.geoms[sc.ngeom], mujoco.mjtGeom.mjGEOM_SPHERE, np.array([0.04 * size] * 3),
                        np.array(c.pos), np.eye(3).ravel(), np.array(col, dtype=np.float32))
    sc.ngeom += 1
  ic = rc.render()
  canvas = Image.new("RGB", (W, HH), (255, 255, 255))
  canvas.paste(Image.fromarray(iv), (0, 40)); canvas.paste(Image.fromarray(ic), (a.w, 40))
  dr = ImageDraw.Draw(canvas)
  dr.text((10, 8), f"{a.name}  {f.get('seg', '')}", font=FONT, fill=(22, 32, 46))
  src = "URDF" if a.urdf else "MJCF"
  dr.text((10, HH - 36), f"{src} の見た目（visual）", font=FONT_S, fill=(60, 70, 85))
  dr.text((a.w + 10, HH - 36), f"{src} の当たり判定（collision、MuJoCo の凸包 {len(coll)}）と接触点", font=FONT_S, fill=(60, 70, 85))
  dr.text((a.w + 10, 46), f"床との接触 {nfl}", font=FONT_S, fill=(200, 40, 30) if nfl else (120, 120, 120))
  dr.text((a.w + 170, 46), f"自己衝突 {nself}（食い込み {npen}）", font=FONT_S, fill=(200, 40, 30) if npen else (120, 120, 120))
  ff.stdin.write(np.asarray(canvas).tobytes())
ff.stdin.close(); ff.wait()
st["self_contact_frames"] /= max(1, len(frames)); st["self_pen_frames"] /= max(1, len(frames))
st["self_pairs"] = dict(sorted(st["self_pairs"].items(), key=lambda x: -x[1])[:6])
if a.json: json.dump(st, open(a.json, "w"), indent=1)
print(a.out, json.dumps({k: st[k] for k in ("ncoll", "excluded_pairs", "floor_contacts_mean", "self_contact_frames", "self_pen_frames")}))
