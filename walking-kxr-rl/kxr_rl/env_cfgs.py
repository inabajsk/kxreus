"""Generic velocity-task env cfg for any KXR leg-type robot.

Unlike walking-hand-rl (which had to override nearly everything -- the hand
crawls on its fingertips, not legs), a KXR biped IS the morphology
``make_velocity_env_cfg()`` was built for. This module mostly just PARAMETERIZES
the stock recipe from the parsed ``RobotSpec`` (torso link, foot links, leg
DOF roles) instead of hand-writing it per robot, and adds exactly one new
task mode -- ``getup`` -- for which upstream has no equivalent (its robots
never start lying down).
"""

from __future__ import annotations

import json
import math
import os
import re

from mjlab.envs import ManagerBasedRlEnvCfg
from mjlab.envs import mdp as envs_mdp
from mjlab.envs.mdp import dr
from mjlab.envs.mdp.actions import JointPositionActionCfg, JointVelocityActionCfg
from mjlab.managers.curriculum_manager import CurriculumTermCfg
from mjlab.managers.event_manager import EventTermCfg
from mjlab.managers.reward_manager import RewardTermCfg
from mjlab.managers.scene_entity_config import SceneEntityCfg
from mjlab.managers.termination_manager import TerminationTermCfg
from mjlab.sensor import ContactMatch, ContactSensorCfg, RayCastSensorCfg
from mjlab.tasks.velocity import mdp as mjlab_velocity_mdp
from mjlab.tasks.velocity.mdp import UniformVelocityCommandCfg
from src.tasks.velocity.velocity_env_cfg import make_velocity_env_cfg

from . import _mdp as mdp
from .robot_cfg import foot_site_name, get_robot_cfg, home_path
from .robots import load_robot_spec

# Per-support-DOF-role posture looseness. Hips/knees need room to stride; ankle
# roll (balance) and the mid-hip roll/yaw stay tighter. Anything not in this
# table (a limb the robot does NOT stand on -- a free arm, the head, a gripper
# -- or an unusual DOF name) gets a loose default: those joints do not affect
# locomotion directly, they just should not be rigid statues.
_ROLE_STD = {
  "hip_pitch": 0.5, "hip_roll": 0.2, "hip_yaw": 0.2,
  "knee": 0.5,
  "ankle_pitch": 0.2, "ankle_roll": 0.1, "ankle_yaw": 0.2,
}
_DEFAULT_STD = 0.3

GAIT_PERIOD = float(os.environ.get("KXR_GAIT_PERIOD", "0.6"))
# rad/s per unit of wheel action (policy output ~N(0, 0.8) at init). The servo
# tops out at 7.48 rad/s; 4 keeps the initial exploration inside that.
WHEEL_ACTION_SCALE = float(os.environ.get("KXR_WHEEL_ACTION_SCALE", "4.0"))


def _clear_inactive_contact_forces() -> None:
  """mujoco_warp 3.5.0 leaves contact.efc_address of an INACTIVE contact (nested
  hulls inside their allowed gap) as it was, so a contact sensor reads whatever
  constraint now sits at that row, usually a foot on the floor. The
  self-collision cost was then near its maximum while merely standing, even in
  the air (2026-12-29). Mark every contact as having no row before the active
  ones are given theirs."""
  from mujoco_warp._src import constraint

  if getattr(constraint.make_constraint, "_kxr_clear", False):
    return
  stock = constraint.make_constraint

  def make_constraint(m, d):
    d.contact.efc_address.fill_(-1)
    stock(m, d)

  make_constraint._kxr_clear = True
  constraint.make_constraint = make_constraint


def _names_expr(names) -> tuple[str, ...]:
  """Exact-name patterns (mjlab matches with re.match, i.e. by PREFIX)."""
  return tuple(re.escape(n) + "$" for n in names)

# Fraction of its mechanical stride a real gait actually uses -- no gait sweeps
# a joint end to end. Calibrated against tools/openloop_gait.py on kxrl4t: a
# 0.0814 m stride delivered once per 0.3 s stance predicts 0.190 m/s, and the
# hand-written open-loop trot measured 0.195 m/s.
STRIDE_UTILIZATION = 0.7
# A support-limb joint counts as a gait joint -- one the posture term must let
# swing -- if it carries this share of the stride, or lifts the tip clear.
GAIT_JOINT_SHARE = 0.5

_PRESETS: dict[str, dict[str, str]] = {
  "walk": {},
  "getup": {"KXR_GETUP": "1", "KXR_GETUP_DR": "1"},
  # Stage 2: resume a flat-ground walk policy on slopes / rough ground.
  "rough": {"KXR_TERRAIN": "1"},
}


class _Opts:
  """Option lookup: explicit environment first, then the task preset."""

  def __init__(self, preset: str) -> None:
    if preset not in _PRESETS:
      raise KeyError("unknown preset {!r} (have {})".format(preset, sorted(_PRESETS)))
    self._values = _PRESETS[preset]

  def raw(self, name: str, default: str = "") -> str:
    value = os.environ.get(name)
    # An env var set to the empty string means "not set" -- otherwise
    # `KXR_IMPRATIO= uv run ...` (the natural way to write "use the default"
    # in a shell loop) reaches float("") and raises.
    if value is None or not value.strip():
      return self._values.get(name, default)
    return value

  def flag(self, name: str) -> bool:
    return self.raw(name).strip().lower() not in ("", "0", "false", "no", "off")

  def num(self, name: str, default: float) -> float:
    return float(self.raw(name, str(default)))


def _home(name: str) -> dict:
  with home_path(name).open() as f:
    return json.load(f)


def _task_overrides(name: str) -> dict:
  """Per-robot task settings that the measurement-based derivation gets wrong.

  ``robot/mjcf/<name>/task.json``, written by hand and carrying its own
  ``why``. This is deliberately NOT part of home.json (which holds measured
  facts) and NOT an environment variable (which play.py would need every time):
  a shipped policy has to replay under exactly the command it was trained on,
  with nothing to remember. Env vars still win over this file, for experiments.

  Only kxrl6 has one so far -- see the file for the two numbers and the
  measurements behind each.
  """
  path = home_path(name).with_name("task.json")
  if not path.exists():
    return {}
  with path.open() as f:
    return json.load(f)


class _SpeedScale:
  """What "moving" means, in this robot's own units.

  Every speed number in the stock recipe is sized for a 1 m/s humanoid: the
  velocity-tracking kernel's std (0.5), and a family of ``command_threshold``
  gates at 0.05-0.1 m/s that switch the gait rewards on only once the robot is
  asked to move "fast enough". Scaling the command down to a 13 cm robot
  without scaling those leaves a task that cannot be solved:

  * tracking. ``exp(-||cmd - v||^2 / std^2)`` with std=0.5 and a 0.1 m/s
    command pays a motionless robot ``exp(-0.01/0.25) = 0.99`` of the maximum.
    Moving is worth 0.01 reward; the action-rate penalty for moving is worth
    more. kxrl4t duly learned to march in place at 0.0014 m/s -- with mean
    reward 63 and a full 1000-step episode, which is why this needs measuring
    rather than reading off the training log.
  * gates. kxrl4t's whole usable speed range tops out at 0.19 m/s, so
    foot_clearance, foot_slip and soft_landing (threshold 0.1) barely switch
    on, while ``stand_still`` -- which penalizes any deviation from the home
    pose -- barely switches OFF.

  So the scale comes from the robot: ``stride_span_m`` (measured by
  measure_home.py: the furthest one support limb can carry its own tip
  fore-aft) delivered once per stance phase gives the top speed it can
  physically hold. The kernel width is half of that, in the legged-gym
  proportion where standing still under a top-speed command scores
  ``exp(-4)``. The commanded band never includes zero -- a target of "don't
  move" is the standing-still basin the playbook warns about.

  ``tools/openloop_gait.py`` checks the result against a hand-written gait:
  the derived ceiling should land near what the morphology can actually do.

  Robots whose home.json predates the stride measurement keep the previous
  hard-coded ladder untouched.
  """

  def __init__(self, stride_span_m: float, gait_period: float,
               v_max_override: float = 0.0) -> None:
    # One stride is delivered per STANCE phase, which is half the gait cycle --
    # dividing by the whole period undercounts the robot by 2x. (It did: the
    # first cut of this put kxrl4t's ceiling at 0.067 m/s when an open-loop
    # trot walks it at 0.194.)
    self.v_max = STRIDE_UTILIZATION * stride_span_m / (0.5 * gait_period)
    # $KXR_VMAX pins the top speed explicitly. The stride-based derivation is
    # calibrated on kxrl4t; on kxrl6's six-limb stance, where every limb lies
    # nearly flat, a single yaw sweep carries the contact point 0.35 m and the
    # derivation claims 0.81 m/s for an 8.6 cm tall body -- seven times what
    # an open-loop tripod actually manages. This is the knob for testing that.
    if v_max_override > 0.0:
      self.v_max = v_max_override
    self.v_min = 0.5 * self.v_max
    self.std = 0.5 * self.v_max
    # The ANGULAR kernel is deliberately left at upstream's 0.7071, even though
    # the same argument that rescales the linear one applies to it on paper: a
    # kxrl4t drifting 0.16 rad/s (90 deg off heading over ten seconds, while
    # commanded straight) scores exp(-0.05) = 0.95, so curving away is nearly
    # free. Rescaling it by the same factor was tried and measured, and it made
    # the robot much worse: heading held (drift 62 -> 17 deg peak) but mean
    # speed fell 0.133 -> 0.027 m/s, with four of six seeds back to standing
    # still. This robot turns as a SIDE EFFECT of walking -- its limbs load
    # asymmetrically -- so pricing yaw error near the task reward just restores
    # the standing-still basin from the other direction. Left as is.

    # "Is it being asked to move?" -- true everywhere in the commanded band.
    self.move_gate = 0.5 * self.v_min


def _home_foot_gap(robot_name: str) -> float:
  """Left-minus-right foot site distance along the torso's +y in the home
  stance (home.json), i.e. how far apart a biped's feet stand."""
  import mujoco
  import numpy as np

  from .robot_cfg import get_spec
  model = get_spec(robot_name).compile()
  data = mujoco.MjData(model)
  with home_path(robot_name).open() as f:
    home = json.load(f)
  for joint, q in (home.get("joint_pos") or {}).items():
    jid = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_JOINT, joint)
    if jid >= 0:
      data.qpos[model.jnt_qposadr[jid]] = q
  mujoco.mj_kinematics(model, data)
  pl = data.site(foot_site_name("lleg")).xpos
  pr = data.site(foot_site_name("rleg")).xpos
  torso = load_robot_spec(robot_name).torso_link
  rot = data.body(torso).xmat.reshape(3, 3)
  gap = float((rot.T @ (np.asarray(pl) - np.asarray(pr)))[1])
  assert gap > 0, "{}: left foot not on the +y side of the right one ({:.4f})".format(robot_name, gap)
  return gap


def kxr_env_cfg(
  robot_name: str, preset: str = "walk", play: bool = False
) -> ManagerBasedRlEnvCfg:
  """Velocity task configuration for one KXR robot. ``preset`` in {"walk","getup"}."""
  opt = _Opts(preset)
  robot = load_robot_spec(robot_name)
  home = _home(robot_name)
  task = _task_overrides(robot_name)
  home_height = float(home["base_height"])
  stride_span = float(home.get("stride_span_m") or 0.0)
  v_max_override = opt.num("KXR_VMAX", float(task.get("v_max", 0.0)))
  # A wheel has no stride to measure: its top speed comes from task.json's
  # v_max (radius x servo speed, derated), so an override alone is enough.
  speed = (_SpeedScale(stride_span, GAIT_PERIOD, v_max_override)
           if stride_span > 0.0 or v_max_override > 0.0 else None)
  wheels = tuple(robot.wheel_joints)
  # m/s, symmetric on x, y and yaw -- 0 (default) leaves every branch below
  # exactly as it was (forward-only, no strafing: see twist.ranges.lin_vel_y's
  # own assignment just below). Every deployed policy so far can only walk
  # forward and turn, which was a deliberate first-generation choice, not a
  # hardware limit -- this opts a run into the fuller command space instead.
  omni_range = opt.num("KXR_OMNI_RANGE", 0.0)
  # "Feet" = the tips of the limbs the measured home stance actually stands on.
  # For most KXR bodies that is the two legs; kxrl4t stands on all four of its
  # identical 2-DOF limbs, so all four are gait limbs (see robots.py).
  support_keys = list(robot.support)
  foot_links = list(robot.support_links)
  foot_sites = tuple(foot_site_name(k) for k in support_keys)
  gait_limbs = robot.support
  if wheels:
    # Only limbs that STEP get the gait clock / clearance / slip terms; a wheel
    # is in contact all the time and its rim slides past the ground by design.
    gait_limbs = robot.legged_support
    support_keys = list(gait_limbs)
    foot_links = [limb.foot_link for limb in gait_limbs.values()]
    foot_sites = tuple(foot_site_name(k) for k in support_keys)

  cfg = make_velocity_env_cfg()
  cfg.scene.entities = {"robot": get_robot_cfg(robot_name)}

  # Flat plane only: no terrain generator, no height scan -- a robot this
  # small has no meaningful use for rough-terrain raycasting.
  assert cfg.scene.terrain is not None
  cfg.scene.terrain.terrain_type = "plane"
  cfg.scene.terrain.terrain_generator = None
  cfg.scene.sensors = tuple(
    s for s in (cfg.scene.sensors or ()) if not isinstance(s, RayCastSensorCfg))
  del cfg.observations["actor"].terms["height_scan"]
  del cfg.observations["critic"].terms["height_scan"]
  cfg.curriculum.pop("terrain_levels", None)
  if foot_sites:
    cfg.observations["critic"].terms["foot_height"].params["asset_cfg"].site_names = foot_sites
  else:
    for term in ("foot_height", "foot_air_time", "foot_contact", "foot_contact_forces"):
      del cfg.observations["critic"].terms[term]

  foot_body_pattern = r"^({})$".format("|".join(re.escape(link) for link in foot_links))
  feet_ground_cfg = ContactSensorCfg(
    name="feet_ground_contact",
    primary=ContactMatch(mode="body", pattern=foot_body_pattern, entity="robot"),
    secondary=ContactMatch(mode="body", pattern="terrain"),
    fields=("found", "force"), reduce="netforce", num_slots=1, track_air_time=True,
  )
  # Torso touching the ground while WALKING means the stance collapsed; while
  # lying down at the START of get-up it is the task's own initial condition,
  # so this termination is popped in that branch below (same "the fallen
  # posture is the task, not a failure" logic walking-hand-rl uses for its
  # palm-down termination).
  torso_ground_cfg = ContactSensorCfg(
    name="torso_ground_contact",
    primary=ContactMatch(mode="body", pattern=re.escape(robot.torso_link), entity="robot"),
    secondary=ContactMatch(mode="body", pattern="terrain"),
    fields=("found", "force"), reduce="netforce", num_slots=1,
  )
  cfg.scene.sensors = (cfg.scene.sensors or ()) + (
    ((feet_ground_cfg,) if foot_links else ()) + (torso_ground_cfg,))

  # Self-collision (robot_cfg.self_collision_plan makes different limbs, and
  # limb vs torso, physically collide) plus a penalty so the policy learns to
  # keep them APART rather than merely being stopped by the contact. Several
  # pairs already touch at zero distance in the home stance (kxrl2g's knees),
  # so it counts substeps whose contact FORCE exceeds a small threshold, not
  # mere touching. The goal is motion that never makes the limbs touch, so even a light touch is priced. Tunable:
  # $KXR_SELFCOL_F (N, default 0.05), $KXR_SELFCOL_W (default 2.0).
  # $KXR_SELFCOL_FIX=1 (default off, so older runs stay comparable): price only
  # real contacts, and the strongest one -- see _clear_inactive_contact_forces.
  self_collision_cfg = ContactSensorCfg(
    name="self_collision",
    primary=ContactMatch(mode="subtree", pattern=robot.torso_link, entity="robot"),
    secondary=ContactMatch(mode="subtree", pattern=robot.torso_link, entity="robot"),
    fields=("found", "force"), num_slots=1, history_length=4,
    reduce="maxforce" if opt.num("KXR_SELFCOL_FIX", 0.0) else "none",
  )
  if opt.num("KXR_SELFCOL_FIX", 0.0):
    _clear_inactive_contact_forces()
  cfg.scene.sensors = cfg.scene.sensors + (self_collision_cfg,)
  # Bipeds also get a foot-spacing floor: the feet may not come closer sideways
  # than they stand in the home stance (minus KXR_FEET_GAP_SLACK, default 3 mm).
  # That is the motion that crossed kxrl2g's feet when side-stepping.
  if set(support_keys) == {"lleg", "rleg"}:
    home_gap = _home_foot_gap(robot_name)
    cfg.rewards["feet_lateral_gap"] = RewardTermCfg(
      func=mdp.feet_lateral_gap,
      weight=-opt.num("KXR_FEET_GAP_W", 1.0),
      params={"min_gap": home_gap - opt.num("KXR_FEET_GAP_SLACK", 0.003),
              "asset_cfg": SceneEntityCfg(
                "robot", site_names=(foot_site_name("lleg"), foot_site_name("rleg")))},
    )
  cfg.rewards["self_collisions"] = RewardTermCfg(
    func=mjlab_velocity_mdp.self_collision_cost,
    weight=-opt.num("KXR_SELFCOL_W", 2.0),
    params={"sensor_name": self_collision_cfg.name,
            "force_threshold": opt.num("KXR_SELFCOL_F", 0.05)},
  )

  # Many small contacts on a plane; no CCD needed (mirrors walking-hand-rl).
  # njmax needs real headroom here: unlike the hand (feet/palm only), EVERY
  # collision geom on a KXR body is enabled against the ground (get-up needs
  # the whole body to be able to push off the floor), so a robot that
  # tips over during WALK training can put its whole body in contact at
  # once too, not just its feet. 300 (the hand's flat-terrain value)
  # overflowed at "njmax must be >= 1212" on kxrl4d's first fall; 900 clears
  # comfortably with room to spare.
  cfg.sim.njmax = int(os.environ.get("KXR_NJMAX", "2000"))  # $KXR_NJMAX: more headroom for bigger meshes (backpack M5)
  cfg.sim.nconmax = None
  cfg.sim.mujoco.ccd_iterations = 50
  cfg.sim.contact_sensor_maxmatch = 128

  # MuJoCo's default impratio=1 makes friction "soft" relative to the normal
  # constraint: a foot starts sliding before Coulomb friction fully engages, so
  # a policy that skates along on planted feet can be physically optimal and no
  # amount of reward shaping will talk it out of that. Raising impratio with an
  # elliptic cone is the standard fix. Off by default -- it changes contact
  # physics for every robot, including the ones whose shipped policies were
  # trained under the stock value -- so it is opt-in per run via $KXR_IMPRATIO.
  # NOTE the nested path: cfg.sim.impratio is silently ignored, only
  # cfg.sim.mujoco.impratio reaches the compiled model.
  impratio = opt.num("KXR_IMPRATIO", 0.0)
  if impratio > 0.0:
    cfg.sim.mujoco.impratio = impratio
    cfg.sim.mujoco.cone = "elliptic"

  cfg.viewer.body_name = robot.torso_link
  cfg.viewer.distance = max(0.5, 6.0 * home_height)
  cfg.viewer.elevation = -15.0

  # These are small, weak-actuator (0.656 N*m) bodies, not full-size
  # humanoids -- top speed is scaled down from upstream's (-1, 2) m/s roughly
  # by leg-length ratio. Forward-only (like the hand) keeps the tracking
  # kernel's useful range concentrated rather than split across +/-.
  twist = cfg.commands["twist"]
  assert isinstance(twist, UniformVelocityCommandCfg)
  twist.ranges.lin_vel_y = (0.0, 0.0)
  twist.heading_command = False
  twist.ranges.heading = None

  if speed is not None:
    # Forward-only, never zero, inside what the morphology can hold. Turning is
    # commanded off while straight-line walking is what is being learned: a
    # yaw command the robot answers by pivoting looks like forward-speed noise
    # to the tracking term.
    twist.ranges.lin_vel_x = (speed.v_min, speed.v_max)
    twist.ranges.ang_vel_z = (0.0, 0.0)
    twist.rel_standing_envs = 0.0
    cfg.rewards["track_linear_velocity"].params["std"] = speed.std
    # The stock ladder walks the command from 0 up to a speed this robot has
    # no way to reach; the band above is already inside its means. Left in
    # place (not popped) when omni_range is on: that override, below, needs
    # cfg.curriculum["command_vel"] to still exist to set its own stages.
    if omni_range <= 0.0:
      cfg.curriculum.pop("command_vel", None)
  else:
    twist.ranges.lin_vel_x = (0.0, 0.3)
    twist.ranges.ang_vel_z = (-0.3, 0.3)
    twist.rel_standing_envs = 0.05
    cfg.curriculum["command_vel"].params["velocity_stages"] = [
      {"step": 0, "lin_vel_x": (0.0, 0.10), "lin_vel_y": (0.0, 0.0),
       "ang_vel_z": (-0.1, 0.1)},
      {"step": 800 * 24, "lin_vel_x": (0.0, 0.20), "lin_vel_y": (0.0, 0.0),
       "ang_vel_z": (-0.2, 0.2)},
      {"step": 1600 * 24, "lin_vel_x": (0.0, 0.30), "lin_vel_y": (0.0, 0.0),
       "ang_vel_z": (-0.3, 0.3)},
    ]

  # A body with no measured stride and no v_max override (kxrow4a6h2m: wheels
  # only, stride 0) has no speed scale to cap against; tasks.py builds every
  # DEFAULT_ROBOTS config at import, so it must not crash here either way.
  if omni_range > 0.0 and speed is not None:
    # Capped to what this ROBOT's own body can actually hold (speed.v_max,
    # already measured above from its own stride) rather than applied as
    # one flat number for all four: kxrl4d/kxrl6/kxrl2g's own v_max (0.29,
    # 0.35, 0.32 m/s) all clear a flat 0.3 comfortably, but kxrl4t's own
    # is only 0.19 -- asking it for 0.3 m/s omnidirectionally was asking
    # for 58% more than it can physically do, in every direction, for the
    # whole run. Real training data said so: alone among the four,
    # kxrl4t's own Metrics/twist/error_vel_xy never recovered (0.33 ->
    # 0.43 m/s over the run) where the other three all ended at 0.19-0.22,
    # and a policy chasing a target that can never be reached has no
    # reason to ever stop increasing its own effort trying. speed is
    # always set here (only the `speed is not None` branch above can
    # reach this one with cfg.curriculum["command_vel"] intact -- see its
    # own guard), so this is never None to cap against.
    effective_omni_range = min(omni_range, speed.v_max)
    # track_linear_velocity's own reward kernel width (std) WAS left
    # exactly as whichever branch above set it (the `speed is not None`
    # branch's own speed.std, sized for a one-sided band roughly half
    # speed.v_max wide -- 0.1-0.175 m/s across these four robots). Real
    # training data then said so: the first omni run (KXR_OMNI_RANGE=0.3,
    # this std left untouched) plateaued in well under its own extension
    # budget while Metrics/twist/error_vel_xy got WORSE between chunks
    # (kxrl4d 0.114 -> 0.136 m/s) -- a kernel this narrow next to errors
    # this large sits so close to zero everywhere in the now much bigger
    # 2D command box that there is little gradient telling "closer" from
    # "further", the exact failure mode _SpeedScale's own class
    # docstring already describes for an unscaled kernel. Set to
    # effective_omni_range itself instead: wider than the old per-robot
    # std on purpose, since the command band is now 2D and several times
    # wider per axis, not guessed independently of that -- retune again
    # from HERE if the same regression shows up.
    cfg.rewards["track_linear_velocity"].params["std"] = effective_omni_range
    # $KXR_OMNI_STD / $KXR_OMNI_WSTD (fine-tuning knobs, default off): narrower
    # linear / yaw tracking kernels. With the defaults a slow robot scores most
    # of the reward standing still: kxrl4t (v_max 0.19) at std 0.19, kxrl2g's
    # yaw at std 0.707 against a +-0.3 rad/s band (~89% for not turning). The
    # 2026-12-24 fine-tunes used 0.08 (kxrl4t) and 0.15 (kxrl2g yaw).
    omni_std = opt.num("KXR_OMNI_STD", 0.0)
    if omni_std > 0:
      cfg.rewards["track_linear_velocity"].params["std"] = omni_std
    omni_wstd = opt.num("KXR_OMNI_WSTD", 0.0)
    if omni_wstd > 0:
      cfg.rewards["track_angular_velocity"].params["std"] = omni_wstd
    twist.ranges.lin_vel_x = (-effective_omni_range, effective_omni_range)
    twist.ranges.lin_vel_y = (-effective_omni_range, effective_omni_range)
    twist.ranges.ang_vel_z = (-0.3, 0.3)
    twist.rel_standing_envs = 0.05
    cfg.curriculum["command_vel"].params["velocity_stages"] = [
      {"step": step,
       "lin_vel_x": (-effective_omni_range * frac, effective_omni_range * frac),
       "lin_vel_y": (-effective_omni_range * frac, effective_omni_range * frac),
       "ang_vel_z": (-0.3 * frac, 0.3 * frac)}
      for step, frac in ((0, 1 / 3), (800 * 24, 2 / 3), (1600 * 24, 1.0))
    ]

  if opt.flag("KXR_TERRAIN"):
    # Stage 2 (see terrain.py): same blind observations, so the flat policy
    # resumes unchanged; the terrain ladder is the curriculum now. The command
    # starts at its FULL range -- this policy already tracks it on the flat --
    # instead of re-ramping from a third of it.
    from .terrain import kxr_terrain_cfg, terrain_levels_survive
    cfg.scene.terrain.terrain_type = "generator"
    cfg.scene.terrain.terrain_generator = kxr_terrain_cfg()
    # Start on the lowest two rows (stairs 0 -> 0.2 of the top step) and climb
    # the ladder by the curriculum; 3 (rows 1-4) put a KXR on 14 mm steps of
    # the l2s ladder from the first episode. $KXR_TL_INIT overrides.
    cfg.scene.terrain.max_init_terrain_level = int(os.environ.get("KXR_TL_INIT", "1"))
    cfg.curriculum.pop("command_vel", None)
    cfg.curriculum["terrain_levels"] = CurriculumTermCfg(
      func=terrain_levels_survive, params={})
    # Terrain contacts can blow a single environment up (kxrl2s on 3.5 cm
    # stairs, 2026-12-26: NaN observations killed the run at iteration ~330).
    # Reset such an environment instead of letting it poison the batch.
    cfg.terminations["nan_detection"] = TerminationTermCfg(
      func=envs_mdp.nan_detection, params={})
    # ... and NaN can still reach an observation group without a NaN in the
    # physics state (critic group, same run, iteration ~1570): sanitize it.
    for group in ("actor", "critic"):
      cfg.observations[group].nan_policy = "sanitize"

  cfg.events["reset_base"].params["pose_range"] = {
    "x": (-0.1, 0.1), "y": (-0.1, 0.1), "z": (0.0, 0.0), "yaw": (-3.14, 3.14),
  }
  cfg.events["push_robot"].params["velocity_range"] = {
    "x": (-0.15, 0.15), "y": (-0.15, 0.15), "z": (0.0, 0.0),
    "roll": (-0.2, 0.2), "pitch": (-0.2, 0.2), "yaw": (-0.3, 0.3),
  }
  cfg.events["foot_friction"].params["asset_cfg"].geom_names = tuple(
    r"^{}_collision\d+$".format(re.escape(link)) for link in foot_links) + tuple(
    r"^{}(_roller\d+)?_collision\d+$".format(re.escape(w)) for w in wheels)
  cfg.events["foot_friction"].params["ranges"] = (0.5, 1.0)
  cfg.events["base_com"].params["asset_cfg"].body_names = (robot.torso_link,)
  # A point mass added at the torso, zero to 200 g, one fixed value per
  # ENVIRONMENT for its whole run (mode="startup", same as foot_friction
  # and base_com right above -- not per episode reset: with 4096 parallel
  # envs the policy still sees the whole 0-200 g range constantly, just
  # never a single env switching payload mid-training). Requested
  # directly: real deployment sometimes carries something (a grabbed
  # object, kxrl2g's own gripper payload) and the policy trained so far
  # has never had to hold a gait together under that extra, asymmetric
  # weight. dr.body_mass (not dr.pseudo_inertia) is deliberately the
  # right call here per that function's own docstring: this models an
  # ADDED point mass at the COM, not a density change of the body
  # itself, so leaving body_inertia untouched is correct, not a shortcut.
  cfg.events["payload_mass"] = EventTermCfg(
    func=dr.body_mass, mode="startup",
    params={
      "asset_cfg": SceneEntityCfg("robot", body_names=(robot.torso_link,)),
      "operation": "add",
      "ranges": (0.0, 0.2),  # kg
    },
  )

  joint_pos_action = cfg.actions["joint_pos"]
  assert isinstance(joint_pos_action, JointPositionActionCfg)
  joint_pos_action.scale = 0.25
  if wheels:
    stepping = tuple(j for j in robot.all_joints if j not in wheels)
    joint_pos_action.actuator_names = _names_expr(stepping)
    cfg.actions["wheel_vel"] = JointVelocityActionCfg(
      entity_name="robot", actuator_names=_names_expr(wheels),
      scale=WHEEL_ACTION_SCALE, use_default_offset=False)
    # Observe/regularize ACTUATED joints only (the passive rollers are joints
    # too), and never a wheel's unbounded ANGLE -- only its speed.
    actuated = SceneEntityCfg("robot", joint_names=_names_expr(robot.all_joints))
    positional = SceneEntityCfg("robot", joint_names=_names_expr(stepping))
    for group in ("actor", "critic"):
      terms = cfg.observations[group].terms
      terms["joint_pos"].params["asset_cfg"] = positional
      terms["joint_vel"].params["asset_cfg"] = actuated
    cfg.rewards["joint_acc_l2"].params["asset_cfg"] = actuated
    cfg.rewards["joint_pos_limits"].params["asset_cfg"] = positional
    cfg.rewards["stand_still"].params["asset_cfg"] = positional
    cfg.rewards["pose"].params["asset_cfg"] = positional

  ##
  # Rewards
  ##
  cfg.rewards["body_orientation_l2"].params["asset_cfg"].body_names = (robot.torso_link,)
  cfg.rewards["body_ang_vel"].params["asset_cfg"].body_names = (robot.torso_link,)
  cfg.rewards["foot_clearance"].params["asset_cfg"].site_names = foot_sites
  cfg.rewards["foot_slip"].params["asset_cfg"].site_names = foot_sites
  # Scale the swing-lift target to the robot's OWN standing height -- a robot
  # standing 0.03 m tall (kxrl4t) cannot lift its foot 0.10 m (upstream's flat
  # default, sized for a human-scale biped).
  clearance_target = max(0.01, 0.25 * home_height)
  cfg.rewards["foot_clearance"].params["target_height"] = clearance_target
  # $KXR_GAIT_WEIGHT overrides the gait-clock weight (upstream: 0.5). The
  # clock's reward is the MEAN match over support limbs, so each limb's stake
  # in it shrinks as limbs are added: 0.25 each for a biped, 0.08 for kxrl6's
  # six. A six-limbed policy trained at 0.5 lifted one arm for good and walked
  # on the other five -- dropping a limb cost it nothing the tracking term did
  # not pay back. Explicit knob for now; the per-limb stake is what should be
  # held constant, but changing the default retunes every trained robot.
  gait_weight = opt.num("KXR_GAIT_WEIGHT", float(task.get("gait_weight", 0.0)))
  if gait_weight > 0.0:
    cfg.rewards["foot_gait"].weight = gait_weight
  cfg.rewards["foot_gait"].params.update({
    "period": GAIT_PERIOD,
    # Antiphase for two legs; a diagonal trot once there are four support
    # limbs. Derived from where each limb attaches, not hard-coded per robot.
    "offset": robot.gait_offsets(gait_limbs),
    "threshold": 0.55,
    "command_threshold": 0.05,
  })
  # Bipeds, opt-in ($KXR_STRIDE_W > 0): each foot in front in turn, on the
  # gait clock above (see rewards.feet_stride_lead). Off by default so every
  # policy trained before it keeps its reward set.
  stride_w = opt.num("KXR_STRIDE_W", 0.0)
  if stride_w > 0.0 and set(gait_limbs) == {"lleg", "rleg"}:
    keys = list(gait_limbs)
    offs = robot.gait_offsets(gait_limbs)
    cfg.rewards["feet_stride_lead"] = RewardTermCfg(
      func=mdp.feet_stride_lead,
      weight=stride_w,
      params={"period": GAIT_PERIOD,
              "offset": [offs[keys.index("lleg")], offs[keys.index("rleg")]],
              "threshold": 0.55, "command_name": "twist",
              "amp_gain": opt.num("KXR_STRIDE_GAIN", 0.5),
              "amp_max": opt.num("KXR_STRIDE_MAX", 0.07),
              "sigma": opt.num("KXR_STRIDE_SIGMA", 0.025),
              "asset_cfg": SceneEntityCfg(
                "robot", site_names=(foot_site_name("lleg"), foot_site_name("rleg")))},
    )
  if wheels and not foot_sites:
    # Wheels only: nothing steps, so no gait clock or foot-tip terms at all.
    for term in ("foot_gait", "foot_clearance", "foot_slip", "soft_landing"):
      cfg.rewards.pop(term, None)

  posture_std = {j: _DEFAULT_STD for j in robot.all_joints}
  for j, role in robot.support_dof_names.items():
    posture_std[j] = _ROLE_STD.get(role, _DEFAULT_STD)

  # A joint that DELIVERS the stride cannot also be pinned near the home pose.
  # The role table above is written for a human-proportioned biped, where hip
  # yaw is a balance DOF worth keeping tight (std 0.2). On kxrl4t hip yaw is
  # the only propulsion DOF there is, and the gait that works sweeps it 0.9 rad
  # -- which at std 0.2 scores exp(-20), i.e. the posture term prices the only
  # available gait at the entire reward. So each support-limb joint that moves
  # its own contact point (fore-aft for a stride, or up for clearance) is given
  # a std as wide as the swing amplitude that stride needs, and the tighter
  # role value is kept only for joints that do neither.
  for joint, m in (home.get("gait_joints") or {}).items():
    if joint not in posture_std:
      continue
    drives_stride = m["span_x_m"] >= GAIT_JOINT_SHARE * stride_span
    lifts_clear = m["span_z_m"] >= clearance_target
    if drives_stride or lifts_clear:
      amplitude = 0.5 * STRIDE_UTILIZATION * m["range_rad"]
      posture_std[joint] = max(posture_std[joint], amplitude)
  for w in wheels:  # a wheel has no "home angle" (see the pose asset_cfg above)
    posture_std.pop(w, None)
  cfg.rewards["pose"].params["std_standing"] = dict(posture_std)
  cfg.rewards["pose"].params["std_walking"] = dict(posture_std)
  cfg.rewards["pose"].params["std_running"] = dict(posture_std)
  cfg.rewards["pose"].params["walking_threshold"] = 0.03
  cfg.rewards["pose"].params["running_threshold"] = 1.0

  if speed is not None:
    # Put every "is it moving?" gate below the commanded band, so the gait
    # terms are live for the whole band and stand_still (which penalizes
    # leaving the home pose) is not.
    for term in ("foot_gait", "foot_clearance", "foot_slip", "soft_landing",
                 "stand_still"):
      if term in cfg.rewards:
        cfg.rewards[term].params["command_threshold"] = speed.move_gate
    cfg.rewards["pose"].params["walking_threshold"] = speed.move_gate
    cfg.rewards["pose"].params["running_threshold"] = speed.v_max

  ##
  # Terminations
  ##
  cfg.terminations["fell_over"].params["limit_angle"] = math.radians(55.0)
  cfg.terminations["torso_down"] = TerminationTermCfg(
    func=mdp.illegal_contact,
    params={"sensor_name": torso_ground_cfg.name, "force_threshold": 3.0},
  )
  # Limbs that must never touch the ground (home.json "no_ground_limbs", written
  # by kxreus kxr-train-stance): e.g. kxra6g walking on its legs alone because
  # the arms are usually carrying something. Any ground contact ends the episode.
  no_ground = list(home.get("no_ground_limbs") or [])
  if no_ground:
    limb_ground_cfg = ContactSensorCfg(
      name="limb_ground_contact",
      primary=ContactMatch(mode="body", entity="robot",
                           pattern=r"^({})-.*$".format("|".join(re.escape(k) for k in no_ground))),
      secondary=ContactMatch(mode="body", pattern="terrain"),
      fields=("found", "force"), reduce="netforce", num_slots=1,
    )
    cfg.scene.sensors = tuple(cfg.scene.sensors or ()) + (limb_ground_cfg,)
    cfg.terminations["limb_down"] = TerminationTermCfg(
      func=mdp.illegal_contact,
      params={"sensor_name": limb_ground_cfg.name, "force_threshold": 1.0},
    )

  # ---- GET-UP task ($KXR_GETUP=1) ----------------------------------------
  # Instead of STARTING in the standing home pose, can the robot RISE into it
  # from lying flat? Locomotion terms are zeroed (scale=0, never deleted --
  # see walking-hand-rl README section 6 for why), reset drops the base to
  # the floor, and the fallen posture becomes the task's start condition
  # rather than a termination.
  if opt.flag("KXR_GETUP"):
    flat_clearance = min(0.02, 0.3 * home_height)
    flat_z = -(home_height - flat_clearance)
    cfg.events["reset_base"].params["pose_range"]["z"] = (flat_z, flat_z)
    twist.ranges.lin_vel_x = (0.0, 0.0)
    twist.ranges.lin_vel_y = (0.0, 0.0)
    twist.ranges.ang_vel_z = (0.0, 0.0)
    for term in ("foot_gait", "foot_clearance", "foot_slip",
                 "track_linear_velocity", "track_angular_velocity", "stand_still"):
      if term in cfg.rewards:
        cfg.rewards[term].weight = 0.0
    cfg.rewards["getup_hold"] = RewardTermCfg(
      func=mdp.getup_hold, weight=20.0,
      params={"target_height": home_height, "asset_cfg": SceneEntityCfg("robot")},
    )
    # The robot starts ON the floor; that termination would end every episode
    # at step 0.
    cfg.terminations.pop("torso_down", None)
    cfg.terminations.pop("limb_down", None)
    # Lying flat puts every link in contact with the floor simultaneously --
    # even more contacts than a mid-walk fall, so this needs MORE headroom
    # than the walk preset's 900, not less. contact_sensor_maxmatch needs the
    # same bump: the stock 64 silently prints "contact match overflow" during
    # training (harmless there) but makes the CUDA graph capture used by
    # play-mode / eval tooling fail outright ("Graph launch error") the first
    # time a flat-on-the-floor reset actually exceeds it.
    cfg.sim.njmax = 2600
    cfg.sim.contact_sensor_maxmatch = 256

    # ---- POSTURE-ROBUST get-up ($KXR_GETUP_DR=1, stacks on KXR_GETUP) -----
    # Rise from a VARIETY of fallen postures (tilted, rotated), not just flat
    # on the back. Requires dropping the tilt-based fell_over termination
    # (fired the instant the body starts tilted, which here is the START
    # condition, not a failure).
    if opt.flag("KXR_GETUP_DR"):
      tilt = opt.num("KXR_DR_TILT", 0.6)
      dz = opt.num("KXR_DR_DZ", 0.01)
      cfg.events["reset_base"].params["pose_range"].update({
        "z": (flat_z - dz, flat_z + dz),
        "roll": (-tilt, tilt), "pitch": (-tilt, tilt), "yaw": (-math.pi, math.pi),
      })
      cfg.terminations.pop("fell_over", None)

  # Terrain-stage anti-collapse knobs (opt-in, 2026-12-26). kxrl2s's terrain
  # run ended stepping in place: pose 0.33 -> 0.87 and foot_gait 0.16 -> 0.41
  # while track_linear_velocity stayed ~0.15, forward 0.18 -> 0.00 m/s.
  #   $KXR_PROGRESS_W  weight of rewards.command_progress (linear, never flat)
  #   $KXR_POSE_SCALE  multiplies the pose reward weight (<1: home pose pays less)
  #   $KXR_GAIT_SCALE  multiplies the foot_gait reward weight
  progress_w = opt.num("KXR_PROGRESS_W", 0.0)
  if progress_w > 0.0:
    cfg.rewards["command_progress"] = RewardTermCfg(
      func=mdp.command_progress, weight=progress_w,
      params={"command_name": "twist", "min_cmd": 0.05, "clip": 1.2})
  for key, term in (("KXR_POSE_SCALE", "pose"), ("KXR_GAIT_SCALE", "foot_gait")):
    k = opt.num(key, 1.0)
    if k != 1.0 and term in cfg.rewards:
      cfg.rewards[term].weight *= k

  # ---- energy / smoothness knobs (2026-12-28, all default OFF) ----
  # The arms of the bipeds swung at about half the joint speed of the legs
  # without cancelling the yaw moment (they had no reason not to), and the
  # knees bent deeper than needed. Opt-in terms to prefer calm, low-energy gaits:
  #   $KXR_ENERGY_W     weight of -sum|tau*qdot| (mechanical power, W)
  #   $KXR_ARM_VEL_W    weight of -sum qdot^2 over the arm joints (*arm-*)
  #   $KXR_KNEE_W       weight of -sum relu(|q-q_home| - $KXR_KNEE_MARGIN)^2 over the knees
  #   $KXR_SMOOTH_SCALE multiplies the action_rate_l2 and joint_acc_l2 penalties
  energy_w = opt.num("KXR_ENERGY_W", 0.0)
  if energy_w > 0.0:
    cfg.rewards["energy"] = RewardTermCfg(func=mdp.mech_power, weight=-energy_w,
      params={"asset_cfg": SceneEntityCfg("robot", joint_names=_names_expr(robot.all_joints))})
  arms = tuple(j for j in robot.all_joints if "arm-" in j)
  arm_w = opt.num("KXR_ARM_VEL_W", 0.0)
  if arm_w > 0.0 and arms:
    cfg.rewards["arm_vel"] = RewardTermCfg(func=envs_mdp.joint_vel_l2, weight=-arm_w,
      params={"asset_cfg": SceneEntityCfg("robot", joint_names=_names_expr(arms))})
  knees = tuple(j for j in robot.all_joints if "knee" in j)
  knee_w = opt.num("KXR_KNEE_W", 0.0)
  if knee_w > 0.0 and knees:
    cfg.rewards["knee_overbend"] = RewardTermCfg(func=mdp.joint_overbend, weight=-knee_w,
      params={"margin": opt.num("KXR_KNEE_MARGIN", 0.25),
              "asset_cfg": SceneEntityCfg("robot", joint_names=_names_expr(knees))})
  # $KXR_TERM_SCALE multiplies the is_terminated (fall) penalty. With every pair
  # of parts checked for self-collision (robot_cfg, 2026-12-27) a walking episode
  # collected about -6 of self_collisions against +1.5 of tracking, so falling at
  # once (-0.2) paid best and four bipeds learned to drop (2026-12-28 bf- runs).
  ts = opt.num("KXR_TERM_SCALE", 1.0)
  if ts != 1.0 and "is_terminated" in cfg.rewards:
    cfg.rewards["is_terminated"].weight *= ts
  sm = opt.num("KXR_SMOOTH_SCALE", 1.0)
  if sm != 1.0:
    for term in ("action_rate_l2", "joint_acc_l2"):
      if term in cfg.rewards: cfg.rewards[term].weight *= sm

  # ---- terrain awareness experiments (2026-12-27, both default OFF) ----
  # $KXR_ACTOR_HIST=N (N >= 2): the actor also sees the last N steps of the
  #   IMU angular velocity, the gravity direction and the joint positions, as
  #   NEW terms appended at the END of the actor group (the original terms keep
  #   their place, so a checkpoint trained without them can be widened with
  #   zero weights by tools/widen_ckpt.py and starts out acting identically).
  #   With a short history a blind policy can notice a slope (gravity keeps
  #   tilting) or a step (a foot stopped early) and adapt its gait. Small
  #   enough for the M5: 36 * N more inputs.
  # $KXR_CRITIC_HEIGHT=1: the critic (training only, never deployed) also gets
  #   a height scan of the ground around the robot (asymmetric actor-critic),
  #   appended at the END of the critic group. The actor stays blind; only the
  #   value estimate knows "a stair is coming", which sharpens the advantage.
  #   Also added on the flat preset (the plane is scanned too) so a checkpoint
  #   with the wider critic loads in every eval.
  hist = int(opt.num("KXR_ACTOR_HIST", 0))
  if hist >= 2:
    import copy
    # the group's own history_length (1) would override every term's: let
    # each term use its own instead (the original terms stay at one step)
    cfg.observations["actor"].history_length = None
    at = cfg.observations["actor"].terms
    for new, old in (("hist_ang_vel", "base_ang_vel"), ("hist_gravity", "projected_gravity"),
                     ("hist_joint_pos", "joint_pos")):
      t = copy.deepcopy(at[old])
      t.history_length = hist
      t.flatten_history_dim = True
      at[new] = t
  if opt.flag("KXR_CRITIC_HEIGHT"):
    from mjlab.sensor import GridPatternCfg, ObjRef
    from mjlab.managers.observation_manager import ObservationTermCfg
    scan_size = (opt.num("KXR_SCAN_X", 0.40), opt.num("KXR_SCAN_Y", 0.24))
    scan = RayCastSensorCfg(
      name="terrain_scan",
      frame=ObjRef(type="body", name=robot.torso_link, entity="robot"),
      ray_alignment="yaw",
      pattern=GridPatternCfg(size=scan_size, resolution=opt.num("KXR_SCAN_RES", 0.04)),
      max_distance=1.0,
      exclude_parent_body=True,
    )
    cfg.scene.sensors = tuple(cfg.scene.sensors or ()) + (scan,)
    cfg.observations["critic"].terms["height_scan"] = ObservationTermCfg(
      func=envs_mdp.height_scan, params={"sensor_name": "terrain_scan"}, scale=1.0)

  if play:
    cfg.episode_length_s = int(1e9)
    cfg.observations["actor"].enable_corruption = False
    cfg.events.pop("push_robot", None)
    cfg.curriculum = {}
    cfg.events["randomize_terrain"] = EventTermCfg(
      func=envs_mdp.randomize_terrain, mode="reset", params={})
    if not opt.flag("KXR_GETUP"):
      # Hold the top of the band this robot was TRAINED on. A fixed 0.2 m/s
      # (the old, unscaled value) asks kxrl4t for three times its mechanical
      # top speed -- an out-of-distribution command, so the clip measures
      # something the policy was never trained to do.
      play_speed = speed.v_max if speed is not None else 0.2
      twist.ranges.lin_vel_x = (play_speed, play_speed)
      twist.ranges.ang_vel_z = (0.0, 0.0)
    twist.debug_vis = False
    _z = cfg.events["reset_base"].params["pose_range"].get("z", (0.0, 0.0))
    cfg.events["reset_base"].params["pose_range"] = {
      "x": (0.0, 0.0), "y": (0.0, 0.0), "z": _z, "yaw": (0.0, 0.0),
    }

  return cfg
