"""The one reward term every KXR robot needs that upstream does not ship:
rising to a target height and HOLDING there, for the get-up task.

Everything else (locomotion, orientation, gait, posture) is upstream's own
``src.tasks.velocity.mdp`` stock recipe -- unlike walking-hand-rl's fingertip
crawl, a KXR biped IS the morphology mjlab's velocity task was built for, so no
bespoke gait-shaping reward is needed. Ported verbatim from
``walking_hand_rl/rewards.py`` (it was already fully generic -- reads only
``root_link_pos_w`` / ``root_com_lin_vel_w``, nothing hand-specific).
"""

from __future__ import annotations

from typing import TYPE_CHECKING

import torch

from mjlab.entity import Entity
from mjlab.managers.scene_entity_config import SceneEntityCfg

if TYPE_CHECKING:
  from mjlab.envs import ManagerBasedRlEnv


def getup_hold(
  env: ManagerBasedRlEnv,
  target_height: float,
  asset_cfg: SceneEntityCfg = SceneEntityCfg("robot"),
) -> torch.Tensor:
  """Reward RISING to a target height and HOLDING there -- for the get-up task.

  A plain exp-kernel on height is farmable by a lunge: spike through the target
  for one frame, bank the reward, fall back. This closes it two ways: ONE-SIDED
  height (clamp at the target, so overshoot earns nothing extra) and a
  STILLNESS gate (multiply by exp(-|root linear velocity|), so a bouncing body
  scores ~0 even while passing through the target height).

  ``target_height`` is meant to be a robot's own kinematic height ceiling
  (``measure_home.py:max_kinematic_height``), not its settled resting height
  -- a crouched robot can sit near its resting height without ever pushing
  its torso further up, which for a multi-limb sprawler (arms and legs both
  reaching the floor) scores a collapsed-looking pose as a success. Height
  alone, one-sided, is what keeps this the SAME reward for a 2-leg biped
  standing up straight and a 6-limb robot pushing its torso up on fully
  extended limbs -- no per-robot special-casing.
  """
  asset: Entity = env.scene[asset_cfg.name]
  height = asset.data.root_link_pos_w[:, 2]
  reached = torch.clamp(height / target_height, max=1.0)
  vel = torch.norm(asset.data.root_com_lin_vel_w, dim=1)
  still = torch.exp(-4.0 * vel)
  return reached * still


def feet_lateral_gap(
  env: ManagerBasedRlEnv,
  min_gap: float,
  scale: float = 0.01,
  asset_cfg: SceneEntityCfg = SceneEntityCfg("robot"),
) -> torch.Tensor:
  """Penalize a biped's feet coming closer sideways than ``min_gap``.

  ``asset_cfg.site_names`` must be (left foot, right foot). The left-minus-right
  foot vector is taken in the torso's own frame and its +y (leftward) part is
  the lateral gap; the cost is how far it falls short of ``min_gap``, in units
  of ``scale`` (1 per cm by default), zero otherwise. Self-collision alone
  only prices legs that are already touching; this keeps the feet from ever
  getting there -- side-stepping kxrl2g drove its ankles 3 cm through each
  other when nothing in the simulation stopped it (2026-12-24).
  """
  from mjlab.utils.lab_api.math import quat_apply_inverse

  asset: Entity = env.scene[asset_cfg.name]
  p = asset.data.site_pos_w[:, asset_cfg.site_ids, :]  # [B, 2, 3]
  d_b = quat_apply_inverse(asset.data.root_link_quat_w, p[:, 0] - p[:, 1])
  return torch.clamp((min_gap - d_b[:, 1]) / scale, min=0.0)


def feet_stride_lead(
  env: ManagerBasedRlEnv,
  period: float,
  offset: list[float],
  threshold: float,
  command_name: str,
  amp_gain: float = 0.5,
  amp_max: float = 0.07,
  sigma: float = 0.025,
  asset_cfg: SceneEntityCfg = SceneEntityCfg("robot"),
) -> torch.Tensor:
  """Reward a biped for putting each foot IN FRONT in turn -- a real stride.

  ``feet_gait`` only times the contacts (left and right in antiphase). A gait
  that keeps the left foot ahead and shuffles both feet back and forth in that
  staggered stance satisfies it perfectly, and that is what kxrl2s learned:
  its left ankle stayed 8-12 cm ahead of the right through every segment of
  the omni evaluation (2026-12-26). This term follows the SAME clock as
  ``feet_gait`` and asks the left-minus-right foot distance along the torso's
  +x to swing between -A and +A: most negative as the left foot lifts off
  (end of its stance), zero mid-swing, most positive as it lands.

  A = amp_gain * vx_command * period, clipped to +-amp_max, so the stride
  scales with the commanded forward speed, reverses for walking backwards,
  and is 0 -- feet side by side, no stagger -- for pure sideways steps and
  turning. ``asset_cfg.site_names`` must be (left foot, right foot) and
  ``offset`` the clock offsets of (left, right) as given to ``feet_gait``.
  """
  import math

  from mjlab.utils.lab_api.math import quat_apply_inverse

  asset: Entity = env.scene[asset_cfg.name]
  p = asset.data.site_pos_w[:, asset_cfg.site_ids, :]
  lead = quat_apply_inverse(asset.data.root_link_quat_w, p[:, 0] - p[:, 1])[:, 0]
  phase = (env.episode_length_buf * env.step_dt) / period
  psi_l = (phase + offset[0]) % 1.0
  swing_mid = 0.5 * (threshold + 1.0)
  cmd = env.command_manager.get_command(command_name)
  amp = torch.clamp(amp_gain * cmd[:, 0] * period, -amp_max, amp_max)
  target = amp * torch.sin(2.0 * math.pi * (psi_l - swing_mid))
  return torch.exp(-torch.square((lead - target) / sigma))


def command_progress(env, command_name, min_cmd=0.05, clip=1.2,
                     asset_cfg=SceneEntityCfg("robot")):
  """Linear reward for body-frame velocity ALONG the commanded xy direction.

  1.0 when the robot moves exactly at the commanded speed, 0 when it stands,
  negative when it backs away, clipped to [-clip, clip]; zero for commands
  slower than ``min_cmd`` (turn-only / stop). Unlike the exp kernel of
  track_linear_velocity it never goes flat: a robot that has slowed to 0.02
  m/s on a 0.24 m/s command still gets a clear gradient back towards it. The
  terrain stage collapsed into stepping in place without it (2026-12-26,
  forward 0.18 -> 0.00 m/s within 800 iterations, std 0.1 kernel).
  """
  asset = env.scene[asset_cfg.name]
  cmd = env.command_manager.get_command(command_name)[:, :2]
  v = asset.data.root_link_lin_vel_b[:, :2]
  n2 = torch.sum(cmd * cmd, dim=1)
  r = torch.clamp(torch.sum(v * cmd, dim=1) / torch.clamp(n2, min=1e-6), -clip, clip)
  return torch.where(n2 > min_cmd * min_cmd, r, torch.zeros_like(r))


def mech_power(env, asset_cfg=SceneEntityCfg("robot")):
  """Mechanical power the servos deliver, sum_j |tau_j * qdot_j| [W] (2026-12-28).

  Penalized (negative weight) to prefer gaits that spend less energy: arms
  that swing without a purpose and deep knee bends both cost power.
  """
  asset = env.scene[asset_cfg.name]
  adr = asset.data.indexing.joint_v_adr
  tau = asset.data.data.qfrc_actuator[:, adr]
  qd = asset.data.data.qvel[:, adr]
  return torch.sum(torch.abs(tau * qd)[:, asset_cfg.joint_ids], dim=1)


def joint_overbend(env, margin=0.25, asset_cfg=SceneEntityCfg("robot")):
  """sum_j relu(|q_j - q_home_j| - margin)^2 over the selected joints (knees):
  bending further than ``margin`` rad from the home pose costs, less is free."""
  asset = env.scene[asset_cfg.name]
  d = (asset.data.joint_pos - asset.data.default_joint_pos)[:, asset_cfg.joint_ids]
  return torch.sum(torch.square(torch.clamp(torch.abs(d) - margin, min=0.0)), dim=1)
