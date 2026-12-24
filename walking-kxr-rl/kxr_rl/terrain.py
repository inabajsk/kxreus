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

from typing import TYPE_CHECKING

import torch

import mjlab.terrains as terrain_gen
from mjlab.managers.scene_entity_config import SceneEntityCfg
from mjlab.terrains.terrain_generator import TerrainGeneratorCfg

if TYPE_CHECKING:
  from mjlab.envs import ManagerBasedRlEnv

TILE_M = 1.0
NUM_LEVELS = 10


def kxr_terrain_cfg(num_cols: int = 12, difficulty_range=(0.0, 1.0),
                    only: str | None = None, equal: bool = False,
                    tile: float = TILE_M) -> TerrainGeneratorCfg:
  """``equal=True`` (evaluation): one column per terrain type, in dict order,
  so an environment's column index names its terrain. Evaluation also uses a
  bigger ``tile``: the scripted command sequence carries a robot up to ~0.7 m
  from its spawn point, off a 1 m training tile into its neighbour's terrain."""
  hs = 0.02   # horizontal resolution: finer than a KXR foot (2-4 cm)
  vs = 0.0005
  sub = {
    "flat": terrain_gen.BoxFlatTerrainCfg(proportion=0.1),
    # Robots spawn at the tile centre. A (non-inverted) pyramid peaks there,
    # so walking out of it is DOWNHILL; the inverted one is a pit: UPHILL.
    "slope_down": terrain_gen.HfPyramidSlopedTerrainCfg(
      proportion=0.15, slope_range=(0.0, 0.36), platform_width=0.3,
      border_width=0.05, horizontal_scale=hs, vertical_scale=vs),
    "slope_up": terrain_gen.HfPyramidSlopedTerrainCfg(
      proportion=0.15, slope_range=(0.0, 0.36), platform_width=0.3,
      border_width=0.05, inverted=True, horizontal_scale=hs, vertical_scale=vs),
    "rough": terrain_gen.HfRandomUniformTerrainCfg(
      proportion=0.2, noise_range=(0.0, 0.010), noise_step=0.001,
      border_width=0.05, horizontal_scale=hs, vertical_scale=vs),
    "waves": terrain_gen.HfWaveTerrainCfg(
      proportion=0.15, amplitude_range=(0.0, 0.015), num_waves=3,
      border_width=0.05, horizontal_scale=hs, vertical_scale=vs),
    "stairs_down": terrain_gen.BoxPyramidStairsTerrainCfg(
      proportion=0.125, step_height_range=(0.0, 0.012), step_width=0.08,
      platform_width=0.3, border_width=0.05),
    "stairs_up": terrain_gen.BoxInvertedPyramidStairsTerrainCfg(
      proportion=0.125, step_height_range=(0.0, 0.012), step_width=0.08,
      platform_width=0.3, border_width=0.05),
  }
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
  terrain.update_env_origins(env_ids, move_up, move_down)
  return torch.mean(terrain.terrain_levels.float())
