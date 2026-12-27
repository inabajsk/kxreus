#!/usr/bin/env python3
"""eus2mujoco.l / eus2urdf.l で書き出した MJCF と URDF を MuJoCo に読み込み、MuJoCo が当たり判定に使う形を描く。

  見た目 (group 2) | MJCF の当たり判定 (group 3、MuJoCo の凸包表示) | 重ねたもの | URDF を MuJoCo で読んだ当たり判定

MuJoCo はメッシュの geom を、そのメッシュの凸包で当たり判定する（mjVIS_CONVEXHULL で、その凸包を描ける）。

usage: render_static.py --xml R.xml --urdf R.urdf --meshdir urdf/meshes --out R.png --json R.json [--name R]
"""
import argparse, json, os, re, tempfile
import numpy as np
os.environ.setdefault("MUJOCO_GL", "egl")
import mujoco
from PIL import Image, ImageDraw, ImageFont

ap = argparse.ArgumentParser()
ap.add_argument("--xml", required=True); ap.add_argument("--urdf", required=True); ap.add_argument("--meshdir", required=True)
ap.add_argument("--out", required=True); ap.add_argument("--json", default=None); ap.add_argument("--name", default="")
ap.add_argument("--w", type=int, default=420); ap.add_argument("--h", type=int, default=420)
ap.add_argument("--azimuth", type=float, default=135); ap.add_argument("--elevation", type=float, default=-22)
a = ap.parse_args()
FONT = ImageFont.truetype("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", 20)
FONT_S = ImageFont.truetype("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", 16)
PAL = np.array([[0.55, 0.68, 0.85], [0.62, 0.80, 0.66], [0.85, 0.72, 0.55], [0.74, 0.62, 0.86], [0.58, 0.80, 0.84], [0.86, 0.62, 0.66]])

def decorate(spec):
  spec.add_texture(name="sky", type=mujoco.mjtTexture.mjTEXTURE_SKYBOX, builtin=mujoco.mjtBuiltin.mjBUILTIN_GRADIENT,
                   rgb1=[0.97, 0.98, 1.0], rgb2=[0.86, 0.9, 0.95], width=64, height=64)
  spec.worldbody.add_light(pos=[0, 0, 3], dir=[0, 0, -1], type=mujoco.mjtLightType.mjLIGHT_DIRECTIONAL)

def brighten(mm):
  mm.vis.headlight.ambient[:] = [0.45, 0.45, 0.45]; mm.vis.headlight.diffuse[:] = [0.65, 0.65, 0.65]
  mm.vis.headlight.specular[:] = [0.1, 0.1, 0.1]

def colour_collision(m, coll):
  for k, g in enumerate(coll): m.geom_rgba[g] = np.r_[PAL[k % len(PAL)], 1.0]

def hull_stats(m, coll):
  nv = 0; vol = 0.0
  for g in coll:
    mid = m.geom_dataid[g]
    if mid >= 0:
      nv += int(m.mesh_graph[m.mesh_graphadr[mid]]) if m.mesh_graphadr[mid] >= 0 else 0
  return nv

# ---- MJCF
spec = mujoco.MjSpec.from_file(a.xml); decorate(spec)
m = spec.compile(); d = mujoco.MjData(m)
mujoco.mj_forward(m, d)
name = lambda mm, g: mujoco.mj_id2name(mm, mujoco.mjtObj.mjOBJ_GEOM, g) or ""
coll = [g for g in range(m.ngeom) if "_collision" in name(m, g)]
vis = [g for g in range(m.ngeom) if "_visual" in name(m, g)]
colour_collision(m, coll); brighten(m)

# ---- URDF: MuJoCo の URDF 読み込みは mesh のファイル名だけを使い、compiler の meshdir から探す
src = open(a.urdf).read()
ext = '<mujoco><compiler meshdir="%s" discardvisual="false" balanceinertia="true" strippath="true"/></mujoco>' % os.path.abspath(a.meshdir)
src = re.sub(r"(<robot[^>]*>)", r"\1" + ext, src, count=1)
with tempfile.NamedTemporaryFile("w", suffix=".urdf", delete=False) as f: f.write(src); tmp = f.name
su = mujoco.MjSpec.from_file(tmp); os.unlink(tmp); decorate(su)
mu = su.compile(); du = mujoco.MjData(mu); mujoco.mj_forward(mu, du)
ucoll = [g for g in range(mu.ngeom) if mu.geom_contype[g] or mu.geom_conaffinity[g]]
uvis = [g for g in range(mu.ngeom) if g not in ucoll]
for g in uvis: mu.geom_rgba[g, 3] = 0.0
colour_collision(mu, ucoll); brighten(mu)

def cam_for(mm, dd):
  c = mujoco.MjvCamera(); c.type = mujoco.mjtCamera.mjCAMERA_FREE
  c.azimuth = a.azimuth; c.elevation = a.elevation; c.distance = 1.05 * mm.stat.extent
  c.lookat[:] = mm.stat.center
  return c

def shot(mm, dd, groups, hull, alpha_vis=None):
  r = mujoco.Renderer(mm, a.h, a.w)
  opt = mujoco.MjvOption(); opt.geomgroup[:] = 0
  for g in groups: opt.geomgroup[g] = 1
  if hull: opt.flags[mujoco.mjtVisFlag.mjVIS_CONVEXHULL] = 1
  r.update_scene(dd, camera=cam_for(mm, dd), scene_option=opt)
  img = r.render(); r.close(); return img

img_v = shot(m, d, [2], False)
img_c = shot(m, d, [3], True)
# 重ねたもの: 見た目を半透明に
save = m.geom_rgba[vis].copy(); m.geom_rgba[vis, 3] = 0.35
save_c = m.geom_rgba[coll].copy(); m.geom_rgba[coll, 3] = 0.55
img_o = shot(m, d, [2, 3], True)
m.geom_rgba[vis] = save; m.geom_rgba[coll] = save_c
img_u = shot(mu, du, [0, 1, 2, 3, 4, 5], True)

W = a.w * 4; HH = a.h + 90
canvas = Image.new("RGB", (W, HH), (255, 255, 255))
for k, im in enumerate((img_v, img_c, img_o, img_u)): canvas.paste(Image.fromarray(im), (k * a.w, 40))
dr = ImageDraw.Draw(canvas)
dr.text((10, 8), a.name, font=FONT, fill=(22, 32, 46))
labels = ("MJCF 見た目", f"MJCF 当たり判定（凸包 {len(coll)}）", "重ねたもの", f"URDF → MuJoCo 当たり判定（{len(ucoll)}）")
for k, t in enumerate(labels): dr.text((k * a.w + 10, HH - 40), t, font=FONT_S, fill=(60, 70, 85))
canvas.save(a.out)
st = {"name": a.name, "mjcf_collision": len(coll), "mjcf_visual": len(vis), "urdf_collision": len(ucoll),
      "bodies": int(m.nbody - 1), "nmesh": int(m.nmesh), "mass": float(sum(m.body_mass)),
      "mesh_vert": int(sum(m.mesh_vertnum[m.geom_dataid[g]] for g in coll)),
      "hull_vert": hull_stats(m, coll)}
if a.json: json.dump(st, open(a.json, "w"), indent=1)
print(a.out, st)
