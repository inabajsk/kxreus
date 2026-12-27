#!/usr/bin/env python3
"""リンクごと / 部品ごとの当たり判定で、MuJoCo の計算時間を比べる（CPU 1 スレッド）。
歩行の記録の姿勢を順に入れて mj_forward（順運動学 + 当たり判定 + 接触の拘束）を測る。
当たりの規則は学習（robot_cfg.self_collision_plan）と同じ: 床 = bit 1、胴の子ごとの部位 k = bit k+1、
同じ部位の中は当てない、立ち姿勢で重なる体の組は外す。

usage: bench_collision.py --qpos X_qpos.json --xml A.xml --xml2 B.xml --home home.json [--json out.json]
"""
import argparse, json, time
import numpy as np
import mujoco

ap = argparse.ArgumentParser()
ap.add_argument("--qpos", required=True); ap.add_argument("--xml", required=True); ap.add_argument("--xml2", required=True)
ap.add_argument("--home", required=True); ap.add_argument("--json"); ap.add_argument("--reps", type=int, default=3)
a = ap.parse_args()
Q = json.load(open(a.qpos)); H = json.load(open(a.home))
jn = [j.split("/")[-1] for j in Q["joints"]]

def build(xml):
  spec = mujoco.MjSpec.from_file(xml)
  torso = spec.worldbody.bodies[0]
  grp = {torso.name: 0}
  for k, ch in enumerate(torso.bodies, start=1):
    st = [ch]
    while st:
      b = st.pop(); grp[b.name] = k; st.extend(b.bodies)
  n = max(grp.values())
  allbits = sum(1 << (k + 1) for k in range(n + 1))
  for g in spec.geoms:
    if "_collision" in g.name:
      k = grp.get(g.parent.name, 0)
      g.contype = 1 << (k + 1); g.conaffinity = 1 | (allbits & ~(1 << (k + 1)))
    else:
      g.contype = 0; g.conaffinity = 0
  spec.worldbody.add_geom(type=mujoco.mjtGeom.mjGEOM_PLANE, size=[5, 5, 0.1], contype=1, conaffinity=allbits)
  m = spec.compile(); d = mujoco.MjData(m)
  qadr = {mujoco.mj_id2name(m, mujoco.mjtObj.mjOBJ_JOINT, j): m.jnt_qposadr[j] for j in range(m.njnt) if m.jnt_type[j] != 0}
  def setq(pos, quat, q):
    d.qpos[:] = 0; d.qpos[0:3] = pos; d.qpos[3:7] = quat
    for k_, v in q.items():
      if k_ in qadr: d.qpos[qadr[k_]] = v
  # 立ち姿勢で重なる体の組を外す（学習と同じ）
  setq([0, 0, 1.0], [1, 0, 0, 0], H.get("joint_pos") or {}); mujoco.mj_forward(m, d)
  for c in d.contact[: d.ncon]:
    if c.dist < -0.0005:
      b1, b2 = m.geom_bodyid[c.geom1], m.geom_bodyid[c.geom2]
      spec.add_exclude(bodyname1=mujoco.mj_id2name(m, 1, b1), bodyname2=mujoco.mj_id2name(m, 1, b2))
  m = spec.compile(); d = mujoco.MjData(m)
  ncoll = sum(1 for g in range(m.ngeom) if "_collision" in (mujoco.mj_id2name(m, 5, g) or ""))
  nvert = int(sum(m.mesh_graph[m.mesh_graphadr[i]] for i in range(m.nmesh) if m.mesh_graphadr[i] >= 0))
  return m, d, qadr, ncoll, nvert, m.nexclude

out = {}
for key, xml in (("link", a.xml), ("part", a.xml2)):
  m, d, qadr, ncoll, nvert, nex = build(xml)
  ts, nc, selfc = [], [], []
  for _ in range(a.reps):
    for f in Q["frames"]:
      d.qpos[:] = 0; d.qpos[0:3] = f["pos"]; d.qpos[3:7] = f["quat"]
      for k_, v in zip(jn, f["q"]):
        if k_ in qadr: d.qpos[qadr[k_]] = v
      t0 = time.perf_counter(); mujoco.mj_forward(m, d); ts.append(time.perf_counter() - t0)
      nc.append(d.ncon)
      selfc.append(sum(1 for c in d.contact[: d.ncon] if m.geom_type[c.geom1] != 0 and m.geom_type[c.geom2] != 0 and c.dist < -0.001))
  ts = np.array(ts) * 1e6
  out[key] = {"geoms": ncoll, "hull_verts": nvert, "excludes": nex, "forward_us_median": float(np.median(ts)), "forward_us_mean": float(ts.mean()),
              "contacts_mean": float(np.mean(nc)), "self_pen_frames": float(np.mean(np.array(selfc) > 0))}
out["speedup"] = out["link"]["forward_us_median"] / out["part"]["forward_us_median"]
print(json.dumps(out))
if a.json: json.dump(out, open(a.json, "w"), indent=1)
