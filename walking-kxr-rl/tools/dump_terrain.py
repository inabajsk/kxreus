"""Write the training terrain grid's height fields to an EusLisp data file.

The grid is the one ``train.py <robot> rough`` builds: the same task config,
the same $KXR_TERRAIN_* variables and the same seed (mjlab's default
``--agent.seed`` is 42, which seeds numpy before the scene, and the terrain
generator draws its own seed from numpy). So the rough tiles hold the very
random bumps the policy was trained on. Read the file with kxr-terrain.l.

    uv run tools/dump_terrain.py kxrl2s --out terrain_l2s.l
    KXR_TERRAIN_HS=0.04 ... uv run tools/dump_terrain.py kxrl2s --out terrain_l2s.l
"""
from __future__ import annotations

import argparse
import os

import mujoco
import numpy as np

os.environ.setdefault("MUJOCO_GL", "egl")


def main() -> None:
  ap = argparse.ArgumentParser()
  ap.add_argument("robot", nargs="?", default="kxrl2s")
  ap.add_argument("--seed", type=int, default=42)
  ap.add_argument("--out", required=True)
  ap.add_argument("--name", default=None, help="preset name written to the file")
  args = ap.parse_args()

  import kxr_rl.tasks as tasks
  from mjlab.envs.manager_based_rl_env import ManagerBasedRlEnv
  from mjlab.scene import Scene
  from mjlab.tasks.registry import load_env_cfg

  cfg = load_env_cfg(tasks.task_id(args.robot, "rough"))
  cfg.scene.num_envs = 1
  ManagerBasedRlEnv.seed(args.seed)  # as ManagerBasedRlEnv.__init__ does
  scene = Scene(cfg.scene, device="cpu")
  model = scene.compile()

  gen_cfg = cfg.scene.terrain.terrain_generator
  names = list(gen_cfg.sub_terrains.keys())
  prop = np.array([c.proportion for c in gen_cfg.sub_terrains.values()])
  prop = prop / prop.sum()
  col_type = [names[int(np.min(np.where(i / gen_cfg.num_cols + 0.001 < np.cumsum(prop))[0]))]
              for i in range(gen_cfg.num_cols)]
  tile = gen_cfg.size[0]
  x0 = -gen_cfg.num_rows * tile * 0.5
  y0 = -gen_cfg.num_cols * tile * 0.5

  tiles = []
  for g in range(model.ngeom):
    if model.geom_type[g] != mujoco.mjtGeom.mjGEOM_HFIELD:
      continue
    h = model.geom_dataid[g]
    nr, nc = int(model.hfield_nrow[h]), int(model.hfield_ncol[h])
    sx, sy, sz, _ = model.hfield_size[h]
    adr = model.hfield_adr[h]
    elev = model.hfield_data[adr:adr + nr * nc].reshape(nr, nc) * sz  # metres
    pos = model.geom_pos[g]
    row = int(round((pos[0] - x0 - tile / 2) / tile))
    col = int(round((pos[1] - y0 - tile / 2) / tile))
    tiles.append((row, col, col_type[col], nr, nc, 2 * sx, 2 * sy, pos[2], elev))
  tiles.sort(key=lambda t: (t[1], t[0]))

  env = {k: v for k, v in os.environ.items() if k.startswith("KXR_TERRAIN")}
  with open(args.out, "w") as f:
    f.write(";; training terrain height fields from walking-kxr-rl tools/dump_terrain.py\n")
    f.write(";; robot task %s, seed %d, %s\n" % (args.robot, args.seed,
            " ".join("%s=%s" % kv for kv in sorted(env.items())) or "default $KXR_TERRAIN_*"))
    f.write(";; heights in mm as MuJoCo stores them: element r*ncol+c is at"
            " x = -sx/2 + c*sx/(ncol-1), y = -sy/2 + r*sy/(nrow-1) from the tile centre\n")
    f.write("(:name :%s :seed %d :tile %g :num-rows %d :num-cols %d\n :col-types (%s)\n :tiles (\n"
            % (args.name or "default", args.seed, tile * 1000, gen_cfg.num_rows, gen_cfg.num_cols,
               " ".join(":" + t.replace("_", "-") for t in col_type)))
    for row, col, ty, nr, nc, sx, sy, z, elev in tiles:
      # as MuJoCo lays a height field out: rows along y, columns along x
      vals = " ".join("%.2f" % v for v in (elev * 1000).flatten())
      f.write("  (:row %d :col %d :type :%s :nrow %d :ncol %d :sx %.1f :sy %.1f :z %.2f\n   :heights #f(%s))\n"
              % (row, col, ty.replace("_", "-"), nr, nc, sx * 1000, sy * 1000, z * 1000, vals))
    f.write(" ))\n")
  print("wrote %s: %d height-field tiles, columns %s" % (args.out, len(tiles), col_type))


if __name__ == "__main__":
  main()
