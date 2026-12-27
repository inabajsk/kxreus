#!/usr/bin/env python3
"""歩行の記録 (omni_eval の *_qpos.json) を MuJoCo で運動学的に再生し、
見た目 | リンクごとの当たり判定 | 部品ごとの当たり判定 を横に並べた動画を作る。

当たり判定は MuJoCo が実際に使う凸包で描く。歩行中に食い込んでいる geom を色分け:
  赤 = 学習で押し合いが起きる食い込み（深さ > 1 mm）
  橙 = 立ち姿勢から重なっているので学習では当たり判定から外していた組（robot_cfg.self_collision_plan と同じ規則）
親子のリンクどうしは MuJoCo が見ないので数えない。

usage: render_collision.py --qpos X_qpos.json --xml link.xml --xml2 perbody.xml --home home.json --out out.mp4 [--name kxrl2g-s3] [--json stats.json]
"""
import argparse, json, os, subprocess
import numpy as np
os.environ.setdefault("MUJOCO_GL", "egl")
import mujoco
from PIL import Image, ImageDraw, ImageFont

ap = argparse.ArgumentParser()
ap.add_argument("--qpos", required=True); ap.add_argument("--xml", required=True); ap.add_argument("--xml2", required=True)
ap.add_argument("--home", required=True); ap.add_argument("--out", required=True)
ap.add_argument("--name", default=""); ap.add_argument("--json", default=None)
ap.add_argument("--w", type=int, default=480); ap.add_argument("--h", type=int, default=400)
ap.add_argument("--maxsec", type=float, default=24.0)
a = ap.parse_args()
FONT = ImageFont.truetype("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", 18)
FONT_S = ImageFont.truetype("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", 15)
Q = json.load(open(a.qpos)); H = json.load(open(a.home))
fps = Q.get("fps", 25); frames = Q["frames"][: int(a.maxsec * fps)]
jn = [j.split("/")[-1] for j in Q["joints"]]

class Scene:
  def __init__(self, xml):
    spec = mujoco.MjSpec.from_file(xml)
    # 当たりの有無はコンパイル時に決まるので、ここで設定する（コンパイル後に変えても効かない）
    for g in spec.geoms:
      on = "_collision" in g.name
      g.contype = 1 if on else 0; g.conaffinity = 1 if on else 0
    spec.add_texture(name="sky", type=mujoco.mjtTexture.mjTEXTURE_SKYBOX, builtin=mujoco.mjtBuiltin.mjBUILTIN_GRADIENT,
                     rgb1=[0.97, 0.98, 1.0], rgb2=[0.86, 0.9, 0.95], width=64, height=64)
    spec.worldbody.add_geom(type=mujoco.mjtGeom.mjGEOM_PLANE, size=[3, 3, 0.1], rgba=[0.86, 0.88, 0.9, 1], contype=0, conaffinity=0, group=0)
    spec.worldbody.add_light(pos=[0, 0, 3], dir=[0, 0, -1], type=mujoco.mjtLightType.mjLIGHT_DIRECTIONAL)
    self.m = m = spec.compile(); self.d = mujoco.MjData(m)
    self.coll = [g for g in range(m.ngeom) if "_collision" in (mujoco.mj_id2name(m, mujoco.mjtObj.mjOBJ_GEOM, g) or "")]
    # 学習と同じ規則: 胴の子ごとの部位（腕・脚・頭）に分け、同じ部位の中どうしは当てない
    root = 1
    self.grp = np.zeros(m.nbody, int)
    for b in range(2, m.nbody):
      a_ = b
      while m.body_parentid[a_] != root and m.body_parentid[a_] != 0: a_ = m.body_parentid[a_]
      self.grp[b] = a_ if m.body_parentid[a_] == root else 0
    self.qadr = {}
    for j in range(m.njnt):
      if m.jnt_type[j] != mujoco.mjtJoint.mjJNT_FREE:
        self.qadr[mujoco.mj_id2name(m, mujoco.mjtObj.mjOBJ_JOINT, j)] = m.jnt_qposadr[j]
    self.base = [s for s in self.coll]  # base colour per collision geom: by body, a few pale tints
    pal = np.array([[0.55, 0.68, 0.85], [0.62, 0.80, 0.66], [0.80, 0.72, 0.58], [0.72, 0.62, 0.84], [0.60, 0.78, 0.82]])
    self.rgba0 = {g: np.r_[pal[m.geom_bodyid[g] % len(pal)], 0.85] for g in self.coll}
    # 立ち姿勢で 0.5 mm より深く重なる組 = 学習で外していた組（体どうしの組で覚える）
    self.set_q(np.zeros(3), np.array([1, 0, 0, 0]), {k: v for k, v in (H.get("joint_pos") or {}).items()})
    self.excl = set()
    for c in self.contacts():
      if c[2] < -0.0005: self.excl.add(c[3])
    self.ncoll = len(self.coll)

  def set_q(self, pos, quat, q):
    d = self.d; d.qpos[:] = 0; d.qpos[0:3] = pos; d.qpos[3:7] = quat
    for k, v in q.items():
      if k in self.qadr: d.qpos[self.qadr[k]] = v
    mujoco.mj_forward(self.m, d)

  def contacts(self):
    out = []
    for c in self.d.contact[: self.d.ncon]:
      b1, b2 = self.m.geom_bodyid[c.geom1], self.m.geom_bodyid[c.geom2]
      if self.grp[b1] == self.grp[b2]: continue
      out.append((c.geom1, c.geom2, c.dist, tuple(sorted((int(b1), int(b2))))))
    return out

def render(r, sc, group, colour, cam):
  opt = mujoco.MjvOption(); opt.geomgroup[:] = 0; opt.geomgroup[0] = 1; opt.geomgroup[group] = 1
  if group == 3: opt.flags[mujoco.mjtVisFlag.mjVIS_CONVEXHULL] = 1
  if colour is not None:
    for g, c in colour.items(): sc.m.geom_rgba[g] = c
  r.update_scene(sc.d, camera=cam, scene_option=opt)
  return r.render()

A, B = Scene(a.xml), Scene(a.xml2)
ext = A.m.stat.extent
rA = mujoco.Renderer(A.m, a.h, a.w); rB = mujoco.Renderer(B.m, a.h, a.w)
cam = mujoco.MjvCamera(); cam.type = mujoco.mjtCamera.mjCAMERA_FREE; cam.azimuth = 135; cam.elevation = -28; cam.distance = max(0.35, 1.15 * ext)
W = a.w * 3; HH = a.h + 70
ff = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{HH}", "-r", str(fps), "-i", "-",
                       "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "24", "-movflags", "+faststart", a.out], stdin=subprocess.PIPE)
st = {"A": {"active": 0, "excl": 0, "pairs": {}}, "B": {"active": 0, "excl": 0, "pairs": {}}, "frames": len(frames),
      "ncoll": [A.ncoll, B.ncoll], "excl_pairs": [len(A.excl), len(B.excl)]}
bn = lambda sc, b: mujoco.mj_id2name(sc.m, mujoco.mjtObj.mjOBJ_BODY, b)
for i, f in enumerate(frames):
  q = dict(zip(jn, f["q"]))
  pos, quat = np.array(f["pos"]), np.array(f["quat"])
  cols, cnt = [], []
  for key, sc in (("A", A), ("B", B)):
    sc.set_q(pos, quat, q)
    col = dict(sc.rgba0); na = ne = 0
    for g1, g2, dist, bp in sc.contacts():
      if dist >= -0.001: continue
      if bp in sc.excl:
        ne += 1; c = np.array([0.95, 0.55, 0.1, 0.95])
      else:
        na += 1; c = np.array([0.9, 0.12, 0.1, 1.0])
        k = "{}|{}".format(bn(sc, bp[0]), bn(sc, bp[1])); st[key]["pairs"][k] = st[key]["pairs"].get(k, 0) + 1
      col[g1] = c; col[g2] = c
    st[key]["active"] += na > 0; st[key]["excl"] += ne > 0
    cols.append(col); cnt.append((na, ne))
  cam.lookat[:] = A.d.xpos[1] if A.m.nbody > 1 else pos
  img0 = render(rA, A, 2, None, cam)
  img1 = render(rA, A, 3, cols[0], cam)
  img2 = render(rB, B, 3, cols[1], cam)
  canvas = Image.new("RGB", (W, HH), (255, 255, 255))
  for k, im in enumerate((img0, img1, img2)): canvas.paste(Image.fromarray(im), (k * a.w, 34))
  dr = ImageDraw.Draw(canvas)
  dr.text((8, 6), f"{a.name}  {f.get('seg', '')}", font=FONT, fill=(22, 32, 46))
  for k, (t, c) in enumerate((("見た目", (95, 107, 122)), (f"リンクごとの当たり判定（{A.ncoll}）", (200, 70, 61)), (f"部品ごとの当たり判定（{B.ncoll}）", (62, 155, 110)))):
    dr.text((k * a.w + a.w // 2 - 100 if k else k * a.w + a.w // 2 - 30, 6) if False else (k * a.w + 8, HH - 32), t, font=FONT_S, fill=c)
  for k, (na, ne) in enumerate(cnt):
    x = (k + 1) * a.w + 8
    dr.text((x, 38), f"食い込み {na}", font=FONT_S, fill=(230, 30, 25) if na else (120, 120, 120))
    dr.text((x + 120, 38), f"外した重なり {ne}", font=FONT_S, fill=(240, 140, 20) if ne else (120, 120, 120))
  ff.stdin.write(np.asarray(canvas).tobytes())
ff.stdin.close(); ff.wait()
for key in ("A", "B"):
  st[key]["active"] /= max(1, len(frames)); st[key]["excl"] /= max(1, len(frames))
  st[key]["pairs"] = dict(sorted(st[key]["pairs"].items(), key=lambda x: -x[1])[:6])
if a.json: json.dump(st, open(a.json, "w"), indent=1)
print(a.out, json.dumps({k: (st[k]["active"], st[k]["excl"]) for k in ("A", "B")}), st["ncoll"], st["excl_pairs"])
