"""Generic per-robot EntityCfg builder for any KXR leg-type robot.

One function, ``get_robot_cfg(name)``, replaces what walking-hand-rl needed a
whole bespoke module for: every KXR body shares one real servo spec and the
same URDF naming convention (see ``robots.py``), so contacts, actuators and the
home keyframe can all be derived from the parsed ``RobotSpec`` instead of
hand-written per robot.

Ground contact: every collision geom on the robot -- not just the feet -- is
enabled against the floor. This is required for the GET-UP task: a robot
lying flat pushes off the ground with its torso, arms and head, not just its
feet. Self-collision between different limbs (and limb vs torso) is ON -- see
``self_collision_plan``; it used to be off (the MJCF converter's default) and a
policy then walked kxrl2g with its legs passing through each other. Foot geoms get a higher friction (a rubber sole) than the rest of the
body (bare plastic sliding); everything is condim=3 so both can generate
tangential (grip) force, exactly the two-cfg-into-one-CollisionCfg pattern
walking-hand-rl's robot_cfg.py documents the footgun for (``disable_other_geoms``
defaults True, so a second CollisionCfg silently switches off the first one's
geoms) -- there is exactly ONE CollisionCfg here for the same reason.
"""

from __future__ import annotations

import functools
import json
import os
import re

import mujoco
import numpy as np

from mjlab.actuator import BuiltinPositionActuatorCfg
from mjlab.entity import EntityArticulationInfoCfg, EntityCfg
from mjlab.utils.spec_config import CollisionCfg

from .robots import (  # noqa: F401  (MJCF_ROOT/mjcf_path/home_path re-exported)
  JOINT_EFFORT_NM,
  JOINT_VELOCITY_RAD_S,
  MJCF_ROOT,
  RobotSpec,
  home_path,
  load_robot_spec,
  mjcf_path,
)
from .wheels import WheelVelocityActuatorCfg, build_wheels

# Bare plastic body sliding on a hard floor vs. a rubber-soled foot -- the same
# grippy-foot / slippery-body split walking-hand-rl's hand uses between its
# fingertips (0.8) and palm (0.5), just less extreme here since a biped's torso
# is not meant to be a propulsion surface, only a get-up contact.
FOOT_FRICTION = 0.8
BODY_FRICTION = 0.6

_KP = float(os.environ.get("KXR_KP", "25.0"))
_KD = float(os.environ.get("KXR_KD", "1.0"))
_ARMATURE = 0.005
# Wheel velocity loop gain (N*m per rad/s of speed error). At the servo's own
# 0.656 N*m stall that saturates at ~3 rad/s of error -- stiff enough to hold
# a commanded speed, soft enough not to chatter at dt=5 ms.
_WHEEL_KV = float(os.environ.get("KXR_WHEEL_KV", "0.2"))
# How much of a joint's hard range the policy may actually command. Exported
# so that anything measuring what the robot can REACH (measure_home.py's
# stride) uses the same range the policy will have.
SOFT_JOINT_POS_LIMIT_FACTOR = 0.9


def foot_site_name(limb_key: str) -> str:
  """Site name for a support limb's tip, e.g. ``"lleg"`` -> ``"lleg_foot"``.

  Keyed by limb, not by "leg": on the KXR bodies that stand on their arms too,
  an arm tip is a foot for every purpose these rewards care about.
  """
  return "{}_foot".format(limb_key)


# ---- self-collision -------------------------------------------------------
# Real parts never pass through each other, so the simulator must not let them
# either: a policy trained with self-collision off learned to walk kxrl2g with
# its knees and ankles driven up to 3 cm through each other (2026-12-24), which
# the hardware simply cannot do. Self-collision used to be off because the
# URDF->MJCF converter (scikit-robot) defaults to it and walking-hand-rl kept
# that; nothing about a KXR body requires it.
#
# Collision geoms are grouped by limb -- every body under one child of the torso
# is one group (a leg, an arm, the head), the torso is its own -- and geoms of
# DIFFERENT groups collide with each other and with the floor. Within one limb
# nothing new collides (parent/child links touch by construction; the convex
# proxies of non-adjacent links on one chain rarely matter and would only cost
# broadphase pairs). Bits: floor = 1, group k = 1 << (k + 1).
#
# The proxies are convex pieces of the visual mesh, a little fat in places, so
# a few cross-group pairs already overlap in the home stance (the two halves of
# a gripper, a thigh against the torso). Pairs that penetrate there by more
# than SELF_OVERLAP_TOL are excluded -- they are modelling artifacts the robot
# demonstrably stands with, and colliding them would push the stance apart.
# Pairs that merely TOUCH at home (kxrl2g's knees, distance 0) stay enabled:
# MuJoCo puts no force on a contact at zero penetration.
SELF_OVERLAP_TOL = 0.0005


def _limb_groups(spec: mujoco.MjSpec, torso_link: str) -> dict[str, int]:
  """Body name -> group: 0 for the torso (and anything above it), k >= 1 for
  every body under the torso's k-th child."""
  groups: dict[str, int] = {}
  torso = spec.body(torso_link)
  for k, child in enumerate(torso.bodies, start=1):
    stack = [child]
    while stack:
      b = stack.pop()
      groups[b.name] = k
      stack.extend(b.bodies)
  for b in spec.bodies:
    groups.setdefault(b.name, 0)
  return groups


# How deep two parts may sink into each other before it counts as a collision
# (2026-12-27). Every pair of parts is checked -- both feet, an arm against the
# body, a thigh against its own shin, a part against its parent link -- but
# surfaces that merely touch or slide on each other are not a collision: MuJoCo
# puts a contact between them only once they are SELF_PENETRATION_ALLOW deep
# (geom gap), so neither the physics nor the self_collisions penalty reacts to
# a touch. Parts already nested at home or around their joint (a servo case in
# its bracket; the convex hulls fill the bracket) get that nesting on top.
# $KXR_SELFCOL_DEPTH overrides it (m).
SELF_PENETRATION_ALLOW = float(os.environ.get("KXR_SELFCOL_DEPTH", "0.001"))


def _set_home(model: mujoco.MjModel, data: mujoco.MjData, name: str) -> None:
  path = home_path(name)
  if path.exists():
    with path.open() as f:
      home = json.load(f).get("joint_pos") or {}
    for joint, q in home.items():
      jid = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_JOINT, joint)
      if jid >= 0:
        data.qpos[model.jnt_qposadr[jid]] = q
  mujoco.mj_kinematics(model, data)


@functools.lru_cache(maxsize=None)
def self_collision_plan(name: str) -> tuple[dict[str, tuple[int, int]],
                                              tuple[tuple[str, str, float], ...]]:
  """(geom name -> (contype, conaffinity), explicit geom pairs (g1, g2, gap)).

  All collision geoms share one bit, so every pair of parts on different
  bodies collides (and every part with the floor). MuJoCo never collides a
  parent body with its child on its own, so those pairs are listed explicitly;
  so is any other pair already deeper than SELF_PENETRATION_ALLOW at home.
  Each explicit pair's gap is how deep it is nested at worst -- at home, or for
  a parent/child pair anywhere in the range of the joints between them -- plus
  SELF_PENETRATION_ALLOW. Measured once per robot.
  """
  spec = mujoco.MjSpec.from_file(str(mjcf_path(name)))
  build_wheels(spec, name)
  bits: dict[str, tuple[int, int]] = {}
  for geom in spec.geoms:
    if "_collision" in geom.name:
      # rollers (passive wheel) touch the floor only
      bits[geom.name] = (0, 1) if "_roller" in geom.name else (2, 3)
      geom.contype, geom.conaffinity = bits[geom.name]
    else:
      geom.contype, geom.conaffinity = 0, 0
  model = spec.compile()
  data = mujoco.MjData(model)
  _set_home(model, data, name)
  home_qpos = data.qpos.copy()
  coll = [g for g in range(model.ngeom) if model.geom_contype[g] == 2]
  by_body: dict[int, list[int]] = {}
  for g in coll:
    by_body.setdefault(int(model.geom_bodyid[g]), []).append(g)
  allow = SELF_PENETRATION_ALLOW
  pairs: dict[tuple[int, int], float] = {}

  def depth(g1: int, g2: int) -> float:
    return max(0.0, -mujoco.mj_geomDistance(model, data, g1, g2, 0.05, None))

  # Pairs inside one limb (any two of its bodies), and the torso against the
  # first two bodies of each limb: sample the limb's joints over their ranges
  # (each joint alone, then random combinations) and allow whatever nesting the
  # convex hulls reach there -- U-brackets filled by their hulls overlap around
  # the hip and the knee although the real parts never touch; the joint limits
  # are what keeps those parts apart. Feet against feet, an arm against the
  # body or a leg, and the torso against the rest of a limb stay at
  # SELF_PENETRATION_ALLOW beyond the home stance.
  robot = load_robot_spec(name)
  torso = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_BODY, robot.torso_link)
  limb_of: dict[int, int] = {}
  depth_of: dict[int, int] = {}
  for bid in range(model.nbody):
    chain, b = [], bid
    while b > 0 and b != torso:
      chain.append(b)
      b = int(model.body_parentid[b])
    if b == torso and chain:
      limb_of[bid] = chain[-1]
      depth_of[bid] = len(chain)
  rng = np.random.default_rng(0)
  for limb in sorted(set(limb_of.values())):
    bodies = [bb for bb, l in limb_of.items() if l == limb and bb in by_body]
    joints = [j for j in range(model.njnt) if int(model.jnt_bodyid[j]) in limb_of
              and limb_of[int(model.jnt_bodyid[j])] == limb
              and model.jnt_type[j] == mujoco.mjtJoint.mjJNT_HINGE]
    keys = []
    for i, b1 in enumerate(bodies):
      for b2 in bodies[i + 1:]:
        keys += [(min(x, y), max(x, y)) for x in by_body[b1] for y in by_body[b2]]
    if torso in by_body:
      for bb in bodies:
        if depth_of[bb] <= 2:
          keys += [(min(x, y), max(x, y)) for x in by_body[torso] for y in by_body[bb]]
    if not keys:
      continue
    rngs = [(model.jnt_range[j] if model.jnt_limited[j] else (-np.pi, np.pi)) for j in joints]
    samples = [{}]
    for j, (lo, hi) in zip(joints, rngs):
      samples += [{j: lo + (hi - lo) * k / 12.0} for k in range(13)]
    for _ in range(200):
      samples.append({j: rng.uniform(lo, hi) for j, (lo, hi) in zip(joints, rngs)})
    worst = dict.fromkeys(keys, 0.0)
    for smp in samples:
      data.qpos[:] = home_qpos
      for j, q in smp.items():
        data.qpos[model.jnt_qposadr[j]] = q
      mujoco.mj_kinematics(model, data)
      for key in keys:
        w = depth(*key)
        if w > worst[key]:
          worst[key] = w
    for key, w in worst.items():
      pairs[key] = w + allow
  # Any other pair nested at home.
  data.qpos[:] = home_qpos
  mujoco.mj_kinematics(model, data)
  for i, g1 in enumerate(coll):
    for g2 in coll[i + 1:]:
      key = (g1, g2)
      if key in pairs or model.geom_bodyid[g1] == model.geom_bodyid[g2]:
        continue
      w = depth(g1, g2)
      if w > 0.0:
        pairs[key] = w + allow
  names = tuple((model.geom(a).name, model.geom(b).name, float(gap))
                for (a, b), gap in sorted(pairs.items()))
  return bits, names


def get_spec(name: str) -> mujoco.MjSpec:
  """Compile one robot's spec: ground contact on every geom, IMU, foot sites."""
  xml = mjcf_path(name)
  if not xml.exists():
    raise FileNotFoundError(
      "{} missing -- build it with `uv run robot/build_mjcf.py {}`".format(xml, name))
  spec = mujoco.MjSpec.from_file(str(xml))
  robot = load_robot_spec(name)
  # Wheels first: this renames their mesh contacts away (so the loop below
  # disables them) and adds a cylinder or passive rollers in their place.
  build_wheels(spec, name)
  foot_links = set(robot.support_links) | set(robot.wheel_joints)

  bits, pairs = self_collision_plan(name)
  kept = 0
  for geom in spec.geoms:
    if "_collision" not in geom.name:
      geom.contype = 0
      geom.conaffinity = 0
      continue
    link = geom.name.rsplit("_collision", 1)[0].split("_roller", 1)[0]
    geom.contype, geom.conaffinity = bits.get(geom.name, (0, 0))
    if geom.contype == 2:
      geom.margin, geom.gap = 0.0, SELF_PENETRATION_ALLOW
    geom.condim = 3
    geom.priority = 1
    geom.friction = [FOOT_FRICTION if link in foot_links else BODY_FRICTION, 0.005, 0.0001]
    kept += 1
  assert kept > 0, "{}: no *_collision geoms found -- conversion produced none?".format(name)
  for g1, g2, gap in pairs:
    spec.add_pair(geomname1=g1, geomname2=g2, condim=3, margin=0.0, gap=gap,
                  friction=[BODY_FRICTION, BODY_FRICTION, 0.005, 0.0001, 0.0001])

  # One site per SUPPORT limb tip -- the gait rewards read foot height and
  # foot slip from here, so it has to sit on the part that touches the floor.
  # measure_home.py measures that point (``foot_offsets``); a link origin is
  # NOT it. kxrl4t's tip link has its origin at the roll joint, 3 cm inboard
  # of the contact patch, and a site there cannot change height when the roll
  # joint swings -- foot_clearance would then be scoring a point that never
  # lifts. Falls back to the origin for a home.json measured before offsets
  # were recorded.
  offsets = {}
  path = home_path(name)
  if path.exists():
    with path.open() as f:
      home = json.load(f)
    offsets = home.get("foot_offsets") or {}
    # KXR_FOOT_SITE=centre: put the site at the middle of the sole instead.
    # measure_home.py's lowest collision vertex is an arbitrary CORNER of a
    # flat sole -- on kxrl2s front-inner for the left foot and rear-inner for
    # the right, 8 cm apart fore-aft -- so every foot-site reward (clearance,
    # slip, lateral gap, stride lead) read the two feet asymmetrically. The
    # policy it trained walked with the left foot always ahead (2026-12-26).
    if os.environ.get("KXR_FOOT_SITE", "") == "centre":
      offsets = home.get("foot_offsets_sole_centre") or offsets
  for limb_key, limb in robot.support.items():
    body = spec.body(limb.foot_link)
    body.add_site(name=foot_site_name(limb_key),
                  pos=list(offsets.get(limb_key, (0.0, 0.0, 0.0))))

  # IMU + root angular momentum, mounted on the torso -- same convention as
  # walking-hand-rl (the stock actor observations read these sensor names).
  torso = spec.body(robot.torso_link)
  torso.add_site(name="imu_in_body", pos=[0.0, 0.0, 0.0], size=[0.005, 0.005, 0.005])
  spec.add_sensor(name="imu_ang_vel", type=mujoco.mjtSensor.mjSENS_GYRO,
                   objtype=mujoco.mjtObj.mjOBJ_SITE, objname="imu_in_body")
  spec.add_sensor(name="imu_lin_vel", type=mujoco.mjtSensor.mjSENS_VELOCIMETER,
                   objtype=mujoco.mjtObj.mjOBJ_SITE, objname="imu_in_body")
  spec.add_sensor(name="imu_lin_acc", type=mujoco.mjtSensor.mjSENS_ACCELEROMETER,
                   objtype=mujoco.mjtObj.mjOBJ_SITE, objname="imu_in_body")
  spec.add_sensor(name="root_angmom", type=mujoco.mjtSensor.mjSENS_SUBTREEANGMOM,
                   objtype=mujoco.mjtObj.mjOBJ_BODY, objname=robot.torso_link)

  return spec


def get_articulation(name: str) -> EntityArticulationInfoCfg:
  robot = load_robot_spec(name)
  wheels = set(robot.wheel_joints)
  actuators = [BuiltinPositionActuatorCfg(
    target_names_expr=tuple(re.escape(j) + "$" for j in robot.all_joints if j not in wheels),
    stiffness=_KP,
    damping=_KD,
    effort_limit=JOINT_EFFORT_NM,
    armature=_ARMATURE,
  )]
  if wheels:
    actuators.append(WheelVelocityActuatorCfg(
      target_names_expr=tuple(re.escape(j) + "$" for j in robot.wheel_joints),
      damping=_WHEEL_KV,
      effort_limit=JOINT_EFFORT_NM,
      armature=_ARMATURE,
    ))
  return EntityArticulationInfoCfg(
    actuators=tuple(actuators),
    soft_joint_pos_limit_factor=SOFT_JOINT_POS_LIMIT_FACTOR)


def get_home_keyframe(name: str) -> EntityCfg.InitialStateCfg:
  path = home_path(name)
  if not path.exists():
    raise FileNotFoundError(
      "{} missing -- measure it with `uv run robot/measure_home.py {}`".format(path, name))
  with path.open() as f:
    home = json.load(f)
  return EntityCfg.InitialStateCfg(
    pos=(0.0, 0.0, home["base_height"]),
    rot=tuple(home["base_quat"]),
    joint_pos=dict(home["joint_pos"]),
    joint_vel={".*": 0.0},
  )


def get_collision_cfg(name: str) -> CollisionCfg:
  robot = load_robot_spec(name)
  foot_pattern = r"^({})(_roller\d+)?_collision\d+$".format(
    "|".join(re.escape(link) for link in (*robot.support_links, *robot.wheel_joints)))
  body_pattern = r".*_collision\d+$"
  # Per-geom limb bitmasks (see self_collision_plan): mjlab applies this cfg
  # AFTER spec_fn, so it has to carry the same values get_spec set.
  bits, _ = self_collision_plan(name)
  contype = {r"(^|/){}$".format(re.escape(g)): t for g, (t, _a) in bits.items()}
  conaffinity = {r"(^|/){}$".format(re.escape(g)): a for g, (_t, a) in bits.items()}
  return CollisionCfg(
    geom_names_expr=(body_pattern,),
    contype=contype,
    conaffinity=conaffinity,
    condim=3,
    priority=1,
    friction={foot_pattern: (FOOT_FRICTION,), body_pattern: (BODY_FRICTION,)},
  )


def get_robot_cfg(
  name: str, init_state: EntityCfg.InitialStateCfg | None = None
) -> EntityCfg:
  """EntityCfg for one KXR robot, ready to drop into a scene.

  ``init_state`` defaults to the measured home keyframe; ``measure_home.py``
  passes a placeholder here since producing that keyframe is its own job.
  """
  return EntityCfg(
    init_state=init_state if init_state is not None else get_home_keyframe(name),
    spec_fn=lambda: get_spec(name),
    articulation=get_articulation(name),
    collisions=(get_collision_cfg(name),),
  )


if __name__ == "__main__":
  import sys

  from mjlab.entity.entity import Entity

  names = sys.argv[1:] or ["kxrl4d"]
  for name in names:
    robot = Entity(get_robot_cfg(name))
    model = robot.spec.compile()
    print("{}: nq={} nu={} nsite={}".format(name, model.nq, model.nu, model.nsite))
