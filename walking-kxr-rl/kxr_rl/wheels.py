"""Wheels on KXR bodies: velocity-driven joints and a contact model that rolls.

kxreus exports a wheel as a hinge (``<limb>-<segment>-w``) whose link carries
the wheel's visual and collision MESHES. Two things about that are wrong for
simulation, and this module fixes both inside ``robot_cfg.get_spec``:

1. **Contact shape.** MuJoCo collides a mesh through its convex hull, which
   for a wheel is a faceted prism -- it rolls like a polygon. A plain wheel
   gets a true cylinder primitive of the measured radius and width instead.

2. **Omni / mecanum wheels.** A real omni or mecanum wheel only grips along
   its rolling direction because of the free rollers on its rim; a rigid
   cylinder grips in every direction, so a four-omni base in simulation could
   never strafe. Each such wheel gets ``n_rollers`` passive roller bodies on
   its rim, each on its own free hinge with a capsule contact: rollers tangent
   to the rim for an omni wheel, at 45 degrees for a mecanum wheel (mirrored
   on the two diagonals, the usual X layout). Capsule size is picked so the
   rolling radius varies < 2% over a revolution (see ``_roller_dims``).

Which kind a robot has is a per-robot hand-written fact in
``robot/mjcf/<name>/task.json`` (``"wheel_type"``: plain / omni / mecanum),
next to its ``v_max`` -- the stride-based speed derivation in env_cfgs has
nothing to measure on a wheel.

Rollers are unactuated joints; everything that reads "the robot's joints"
for control, observation or regularization is restricted to the actuated set
(``RobotSpec.all_joints``) in env_cfgs, so they add no observation or action
dimensions -- only contacts.
"""

from __future__ import annotations

import functools
import json
import math

import mujoco
import numpy as np

from .robots import home_path, is_wheel_joint, mjcf_path

N_ROLLERS = 16
ROLLER_RADIUS_FRAC = 0.2      # capsule radius as a fraction of wheel radius
ROLLER_MASS_KG = 0.0005
ROLLER_ARMATURE = 1e-6
ROLLER_DAMPING = 1e-5
WHEEL_TYPES = ("plain", "omni", "mecanum")


def roller_joint_name(wheel: str, k: int) -> str:
  # Deliberately NOT prefixed by the wheel's own name: mjlab resolves joint
  # patterns with re.match (a PREFIX match), so "lleg-crotch-w" would also
  # select "lleg-crotch-w_roller3" everywhere a wheel is named.
  return "wroller_{}_{}".format(wheel, k)


def roller_body_name(wheel: str, k: int) -> str:
  return "{}_roller{}".format(wheel, k)


def task_settings(name: str) -> dict:
  path = home_path(name).with_name("task.json")
  if not path.exists():
    return {}
  with path.open() as f:
    return json.load(f)


def wheel_type(name: str) -> str:
  t = task_settings(name).get("wheel_type", "plain")
  if t not in WHEEL_TYPES:
    raise ValueError("{}: wheel_type {!r} not in {}".format(name, t, WHEEL_TYPES))
  return t


@functools.lru_cache(maxsize=None)
def wheel_geometry(name: str) -> dict[str, dict]:
  """Per wheel joint, in its OWN body frame: axle direction, tyre centre,
  radius and half-width -- measured from the collision mesh vertices at the
  MJCF's zero pose."""
  model = mujoco.MjModel.from_xml_path(str(mjcf_path(name)))
  data = mujoco.MjData(model)
  mujoco.mj_forward(model, data)
  out: dict[str, dict] = {}
  for j in range(model.njnt):
    jname = mujoco.mj_id2name(model, mujoco.mjtObj.mjOBJ_JOINT, j)
    if not jname or not is_wheel_joint(jname):
      continue
    b = model.jnt_bodyid[j]
    axis_w = data.xaxis[j].copy()
    anchor_w = data.xanchor[j].copy()
    pts = []
    for g in range(model.ngeom):
      gname = mujoco.mj_id2name(model, mujoco.mjtObj.mjOBJ_GEOM, g) or ""
      if model.geom_bodyid[g] != b or "_collision" not in gname:
        continue
      if model.geom_type[g] != mujoco.mjtGeom.mjGEOM_MESH:
        continue
      mid = model.geom_dataid[g]
      v = model.mesh_vert[model.mesh_vertadr[mid]:model.mesh_vertadr[mid] + model.mesh_vertnum[mid]]
      rot = data.geom_xmat[g].reshape(3, 3)
      pts.append(v @ rot.T + data.geom_xpos[g])
    if not pts:
      raise ValueError("{}: wheel {} has no collision mesh to measure".format(name, jname))
    p = np.vstack(pts) - anchor_w
    along = p @ axis_w
    radial = np.linalg.norm(p - np.outer(along, axis_w), axis=1)
    centre_w = anchor_w + axis_w * 0.5 * (along.min() + along.max())
    # world -> body frame
    brot = data.xmat[b].reshape(3, 3)
    bpos = data.xpos[b]
    out[jname] = {
      "axis": (brot.T @ axis_w).tolist(),
      "centre": (brot.T @ (centre_w - bpos)).tolist(),
      "centre_world": centre_w.tolist(),
      "radius": float(radial.max()),
      "half_width": float(0.5 * (along.max() - along.min())),
    }
  # The CAD axles are not all at one height (kxrow4's left/right pair sits
  # 1 mm above its front/back pair), and a rigid four-wheel base then rests on
  # three wheels with the fourth spinning in the air -- open-loop checks showed
  # rleg-crotch-w having no effect at all. Grow each contact radius so every
  # wheel bottom (at the zero pose, axles horizontal) reaches the lowest one.
  if out:
    bottoms = {k: v["centre_world"][2] - v["radius"] for k, v in out.items()}
    lowest = min(bottoms.values())
    for k, v in out.items():
      v["radius"] += bottoms[k] - lowest
  return out


def _quat_z_to(v: np.ndarray) -> list[float]:
  """Unit quaternion rotating +z onto ``v``."""
  v = v / np.linalg.norm(v)
  z = np.array([0.0, 0.0, 1.0])
  c = float(z @ v)
  if c > 1.0 - 1e-9:
    return [1.0, 0.0, 0.0, 0.0]
  if c < -1.0 + 1e-9:
    return [0.0, 1.0, 0.0, 0.0]
  axis = np.cross(z, v)
  axis /= np.linalg.norm(axis)
  half = 0.5 * math.acos(c)
  return [math.cos(half), *(math.sin(half) * axis)]


def _roller_dims(radius: float, angle: float) -> tuple[float, float]:
  """Capsule radius and half-length so neighbouring rollers just meet along
  the rim: 16 rollers keep the rolling radius within 1.5% over a turn."""
  r = ROLLER_RADIUS_FRAC * radius
  half_len = math.pi * (radius - r) / N_ROLLERS / math.cos(angle)
  return r, half_len


def build_wheels(spec: mujoco.MjSpec, name: str) -> list[str]:
  """Replace every wheel's mesh contact with a rolling one. Returns the names
  of the geoms that now touch the ground (for friction patterns)."""
  geo = wheel_geometry(name)
  if not geo:
    return []
  kind = wheel_type(name)
  contact_geoms: list[str] = []
  for wheel, g in geo.items():
    body = spec.body(wheel)
    for geom in body.geoms:
      if "_collision" in geom.name:
        geom.name = geom.name.replace("_collision", "_meshcoll")
    axis = np.array(g["axis"])
    axis /= np.linalg.norm(axis)
    centre = np.array(g["centre"])
    R = g["radius"]
    if kind == "plain":
      gname = "{}_collision0".format(wheel)
      body.add_geom(name=gname, type=mujoco.mjtGeom.mjGEOM_CYLINDER,
                    size=[R, g["half_width"], 0.0], pos=centre.tolist(),
                    quat=_quat_z_to(axis), group=3)
      contact_geoms.append(gname)
      continue
    angle = math.radians(45.0) if kind == "mecanum" else 0.0
    # X layout: front-left and rear-right rollers at +45, the other diagonal
    # at -45 (sides from the wheel's world position, not its name).
    cw = np.array(g["centre_world"])
    sign = 1.0 if (cw[0] >= 0.0) == (cw[1] >= 0.0) else -1.0
    r, half_len = _roller_dims(R, angle)
    # two unit vectors spanning the wheel plane
    u0 = np.cross(axis, [1.0, 0.0, 0.0])
    if np.linalg.norm(u0) < 1e-6:
      u0 = np.cross(axis, [0.0, 0.0, 1.0])
    u0 /= np.linalg.norm(u0)
    v0 = np.cross(axis, u0)
    for k in range(N_ROLLERS):
      th = 2.0 * math.pi * k / N_ROLLERS
      radial = math.cos(th) * u0 + math.sin(th) * v0
      tangent = -math.sin(th) * u0 + math.cos(th) * v0
      rax = math.cos(angle) * tangent + sign * math.sin(angle) * axis
      pos = centre + (R - r) * radial
      child = body.add_body(name=roller_body_name(wheel, k), pos=pos.tolist(),
                            quat=_quat_z_to(rax))
      child.add_joint(name=roller_joint_name(wheel, k), type=mujoco.mjtJoint.mjJNT_HINGE,
                      axis=[0.0, 0.0, 1.0], damping=ROLLER_DAMPING,
                      armature=ROLLER_ARMATURE)
      gname = "{}_collision0".format(roller_body_name(wheel, k))
      vol = math.pi * r * r * 2 * half_len + 4.0 / 3.0 * math.pi * r ** 3
      child.add_geom(name=gname, type=mujoco.mjtGeom.mjGEOM_CAPSULE,
                     size=[r, half_len, 0.0], density=ROLLER_MASS_KG / vol, group=3)
      contact_geoms.append(gname)
  return contact_geoms


# --- velocity actuator with a SPEED control range --------------------------
# mjlab's create_velocity_actuator sets inheritrange=1, i.e. copies the joint's
# POSITION range (+-1745 rad here) into the actuator's control range, which
# MuJoCo rejects for a velocity actuator ("invalid control range"). A wheel's
# control is a speed, bounded by the servo's own 7.48 rad/s.
from dataclasses import dataclass  # noqa: E402

from mjlab.actuator import BuiltinVelocityActuatorCfg  # noqa: E402
from mjlab.actuator.builtin_actuator import BuiltinVelocityActuator  # noqa: E402

from .robots import JOINT_VELOCITY_RAD_S  # noqa: E402


@dataclass(kw_only=True)
class WheelVelocityActuatorCfg(BuiltinVelocityActuatorCfg):
  """Builds a STOCK BuiltinVelocityActuator (mjlab batches built-in actuators
  by their exact class, so a subclass would be dropped from that path) and
  fixes only its control range after it has written itself into the spec."""

  def build(self, entity, target_ids, target_names):
    act = BuiltinVelocityActuator(self, entity, target_ids, target_names)
    stock_edit_spec = act.edit_spec

    def edit_spec(spec, names):
      stock_edit_spec(spec, names)
      for mjs in act._mjs_actuators:
        mjs.inheritrange = 0.0
        mjs.ctrlrange[:] = [-JOINT_VELOCITY_RAD_S, JOINT_VELOCITY_RAD_S]

    act.edit_spec = edit_spec
    return act
