"""Stage 2 of the curriculum: slopes and uneven ground, scaled for KXR bodies.

Stage 1 (``walk``) trains on a flat plane. ``rough`` resumes that SAME policy
(same blind observation vector -- no height scan -- so the flat checkpoint
loads unchanged) on a terrain grid whose difficulty rises row by row, and
moves each environment up or down that ladder by how its last episode went.

Upstream's ROUGH_TERRAINS_CFG is sized for a 1 m humanoid (10 cm stairs, 20 cm
waves, 8 m tiles). A KXR body stands 3-20 cm tall and walks 0.1-0.3 m/s, so
every dimension here is scaled down ~10x while slopes keep their real angle:

  slope (pit = up, peak = down)  0 .. 0.36 rise/run  (0 .. 20 deg)
  random rough               0 .. 10 mm noise on a 2 cm grid
  waves                      0 .. 15 mm amplitude
  stairs (up / down)         0 .. 12 mm steps, 8 cm treads

One absolute scale for every body, on purpose: the evaluation compares how
far each morphology gets up the SAME ladder.

Promotion rule (``terrain_levels_survive``). Upstream promotes on distance
walked from the tile origin, which suits a forward-only command; under
omnidirectional commands resampled every 3-8 s the net displacement is a
random walk and almost never reaches half a tile. Here an environment moves
UP a level if its episode ran to the time limit (did not fall) AND it
actually travelled (net displacement > 25% of a tile), and DOWN a level if it
fell.
"""

from __future__ import annotations

import math
import os
from dataclasses import dataclass
from typing import TYPE_CHECKING

import mujoco
import numpy as np
import torch

import mjlab.terrains as terrain_gen
from mjlab.managers.scene_entity_config import SceneEntityCfg
from mjlab.terrains.terrain_generator import TerrainGeneratorCfg, TerrainGeometry, TerrainOutput

if TYPE_CHECKING:
  from mjlab.envs import ManagerBasedRlEnv

TILE_M = 1.0
NUM_LEVELS = 10


def _force_nxn_broadphase() -> None:
  """Above 250k geom pairs mujoco_warp's put_model switches to its SAP
  broadphase, which finds NO contacts at 4096 worlds with ~2800 geoms: every
  robot fell through the floor, with no warning (64 worlds were fine,
  2026-12-28). Keep the all-pairs broadphase; about 15 % slower."""
  import mujoco_warp as mjw

  if getattr(mjw.put_model, "_kxr_nxn", False):
    return
  stock = mjw.put_model

  def put_model(*args, **kwargs):
    model = stock(*args, **kwargs)
    model.opt.broadphase = mjw.BroadphaseType.NXN
    return model

  put_model._kxr_nxn = True
  mjw.put_model = put_model


@dataclass(kw_only=True)
class BoxSlopeTerrainCfg(terrain_gen.SubTerrainCfg):
  """The hfield pyramid slopes, same shape, from convex solids; the tile edge
  stays at z = 0. inverted: a pit, the union of four tilted slabs (height =
  slope * max(|x|, |y|) beyond the platform). Not inverted: a hill, one convex
  frustum mesh."""

  slope_range: tuple[float, float]
  platform_width: float = 0.3
  inverted: bool = False

  def function(self, difficulty, spec, rng):
    body = spec.body("terrain")
    slope = self.slope_range[0] + difficulty * (self.slope_range[1] - self.slope_range[0])
    half, plat, th = self.size[0] / 2, self.platform_width / 2, 0.1
    run = half - plat
    h = slope * run
    out = []

    def add(**kw):
      out.append(TerrainGeometry(geom=body.add_geom(**kw), color=(0.45, 0.6, 0.5, 1.0)))

    if not self.inverted:
      vert = [(sx * r, sy * r, z) for r, z in ((half, -th), (half, 0.0), (plat, max(h, 1e-4)))
              for sx in (-1, 1) for sy in (-1, 1)]
      name = f"kxr_hill_{len(spec.meshes)}_{int(rng.integers(1 << 30))}"
      spec.add_mesh(name=name, uservert=np.array(vert, dtype=float).flatten().tolist())
      add(type=mujoco.mjtGeom.mjGEOM_MESH, meshname=name, pos=(half, half, 0.0))
      return TerrainOutput(origin=np.array([half, half, max(h, 1e-4)]), geometries=out)
    ang = math.atan(slope)
    for k in range(4):
      yaw = k * math.pi / 2
      # middle of the slab's top surface, then half a thickness down its normal
      r = plat + run / 2 + math.sin(ang) * th / 2
      cyw, syw, cp, sp = math.cos(yaw / 2), math.sin(yaw / 2), math.cos(-ang / 2), math.sin(-ang / 2)
      add(type=mujoco.mjtGeom.mjGEOM_BOX, size=(run / 2 / math.cos(ang), half, th / 2),
          pos=(half + r * math.cos(yaw), half + r * math.sin(yaw), -h / 2 - math.cos(ang) * th / 2),
          quat=(cyw * cp, -syw * sp, cyw * sp, syw * cp))
    add(type=mujoco.mjtGeom.mjGEOM_BOX, size=(plat, plat, th / 2), pos=(half, half, -h - th / 2))
    return TerrainOutput(origin=np.array([half, half, -h]), geometries=out)


def kxr_terrain_cfg(num_cols: int = 12, difficulty_range=(0.0, 1.0),
                    only: str | None = None, equal: bool = False,
                    tile: float = TILE_M) -> TerrainGeneratorCfg:
  """``equal=True`` (evaluation): one column per terrain type, in dict order,
  so an environment's column index names its terrain. Evaluation also uses a
  bigger ``tile``: the scripted command sequence carries a robot up to ~0.7 m
  from its spawn point, off a 1 m training tile into its neighbour's terrain."""
  # horizontal resolution: finer than a KXR foot (2-4 cm). $KXR_TERRAIN_HS
  # coarsens it: a biped whose whole body collides with the ground (kxrl2s,
  # 30 joints, every link a collision mesh) overflows MuJoCo's 50 contacts
  # per hfield-geom pair at 2 cm and never gets past the first reset.
  hs = float(os.environ.get("KXR_TERRAIN_HS", "0.02"))
  vs = 0.0005
  # Harder ladders on request ($KXR_TERRAIN_*; defaults = the ladder above).
  # KXR-L6's "hard parkour" stage (2026-12-25) topped out at 18 deg slopes and
  # 3.5 cm stairs: KXR_TERRAIN_STAIR=0.035 with a tread a biped's 10 cm sole
  # fits on (KXR_TERRAIN_TREAD=0.12) reproduces it for kxrl2s.
  env = os.environ.get
  slope = float(env("KXR_TERRAIN_SLOPE", "0.36"))
  stair = float(env("KXR_TERRAIN_STAIR", "0.012"))
  tread = float(env("KXR_TERRAIN_TREAD", "0.08"))
  noise = float(env("KXR_TERRAIN_ROUGH", "0.010"))
  wave = float(env("KXR_TERRAIN_WAVE", "0.015"))
  sub = {
    "flat": terrain_gen.BoxFlatTerrainCfg(proportion=0.1),
    # Robots spawn at the tile centre. A (non-inverted) pyramid peaks there,
    # so walking out of it is DOWNHILL; the inverted one is a pit: UPHILL.
    "slope_down": terrain_gen.HfPyramidSlopedTerrainCfg(
      proportion=0.15, slope_range=(0.0, slope), platform_width=0.3,
      border_width=0.05, horizontal_scale=hs, vertical_scale=vs),
    "slope_up": terrain_gen.HfPyramidSlopedTerrainCfg(
      proportion=0.15, slope_range=(0.0, slope), platform_width=0.3,
      border_width=0.05, inverted=True, horizontal_scale=hs, vertical_scale=vs),
    "rough": terrain_gen.HfRandomUniformTerrainCfg(
      proportion=0.2, noise_range=(0.0, noise), noise_step=0.001,
      border_width=0.05, horizontal_scale=hs, vertical_scale=vs),
    "waves": terrain_gen.HfWaveTerrainCfg(
      proportion=0.15, amplitude_range=(0.0, wave), num_waves=3,
      border_width=0.05, horizontal_scale=hs, vertical_scale=vs),
    "stairs_down": terrain_gen.BoxPyramidStairsTerrainCfg(
      proportion=0.125, step_height_range=(0.0, stair), step_width=tread,
      platform_width=0.3, border_width=0.05),
    "stairs_up": terrain_gen.BoxInvertedPyramidStairsTerrainCfg(
      proportion=0.125, step_height_range=(0.0, stair), step_width=tread,
      platform_width=0.3, border_width=0.05),
  }
  # $KXR_TERRAIN_BOX=1: no height fields at all. The part hulls of the new body
  # model bounce off an hfield (kxrl4t under a STOP command jumped to 2.6x its
  # standing height on a 1.6 % slope, 2026-12-28; grid size, ccd_iterations,
  # time step and base thickness did not help) while the same policy stands
  # still on boxes. Both slopes keep their exact shape,
  # rough is a grid of random-height cells, waves is dropped.
  if env("KXR_TERRAIN_BOX", "") == "1":
    _force_nxn_broadphase()
    sub["slope_down"] = BoxSlopeTerrainCfg(proportion=0.15, slope_range=(0.0, slope))
    sub["slope_up"] = BoxSlopeTerrainCfg(proportion=0.15, slope_range=(0.0, slope), inverted=True)
    sub["rough"] = terrain_gen.BoxRandomGridTerrainCfg(
      proportion=0.2, grid_width=0.12, grid_height_range=(0.0, noise / 2),
      platform_width=0.3, border_width=0.05)
    del sub["waves"]
  # $KXR_TERRAIN_MIX="slope_up=0.3,stairs_up=0.3": override sub-terrain
  # proportions (the generator normalises them) to train more on what fails.
  for kv in filter(None, env("KXR_TERRAIN_MIX", "").split(",")):
    k, v = kv.split("=")
    sub[k.strip()].proportion = float(v)
  if only is not None:
    sub = {only: sub[only]}
    sub[only].proportion = 1.0
  if equal:
    for cfg in sub.values():
      cfg.proportion = 1.0
    num_cols = len(sub)
  return TerrainGeneratorCfg(
    size=(tile, tile),
    border_width=2.0,
    num_rows=NUM_LEVELS,
    num_cols=num_cols if only is None else 1,
    curriculum=True,
    difficulty_range=difficulty_range,
    sub_terrains=sub,
    add_lights=True,
  )


def terrain_levels_survive(
  env: ManagerBasedRlEnv,
  env_ids: torch.Tensor,
  asset_cfg: SceneEntityCfg = SceneEntityCfg("robot"),
) -> torch.Tensor:
  asset = env.scene[asset_cfg.name]
  terrain = env.scene.terrain
  assert terrain is not None
  distance = torch.norm(
    asset.data.root_link_pos_w[env_ids, :2] - env.scene.env_origins[env_ids, :2], dim=1)
  survived = env.termination_manager.time_outs[env_ids]
  move_up = survived & (distance > 0.25 * TILE_M)
  move_down = ~survived
  # $KXR_TL_TRACK=1: also judge HOW WELL it walked, not only whether it fell.
  # Surviving was the whole test before, so on hard tiles standing still was
  # the safe answer: kxrl2s's terrain run (2026-12-26) let its tracking reward
  # sink from 0.21 to 0.11 and ended walking 0.005 m/s on a 0.24 m/s command
  # while "never falling" -- KXR-L6 hit the same (its terrain_levels stuck).
  # Now the episode's mean velocity-tracking reward per second (fraction of
  # the term's weight) must reach $KXR_TL_UP to move up, and below
  # $KXR_TL_DOWN it moves down even without a fall.
  if os.environ.get("KXR_TL_TRACK", "") == "1":
    rm = env.reward_manager
    w = rm.get_term_cfg("track_linear_velocity").weight
    secs = torch.clamp(env.episode_length_buf[env_ids].float() * env.step_dt, min=env.step_dt)
    track = rm._episode_sums["track_linear_velocity"][env_ids] / secs / w
    move_up = move_up & (track > float(os.environ.get("KXR_TL_UP", "0.12")))
    move_down = move_down | (survived & (track < float(os.environ.get("KXR_TL_DOWN", "0.06"))))
  terrain.update_env_origins(env_ids, move_up, move_down)
  return torch.mean(terrain.terrain_levels.float())
