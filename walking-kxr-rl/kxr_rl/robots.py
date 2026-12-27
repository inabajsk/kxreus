"""Auto-configure an arbitrary KXR modular robot from its URDF + eus2yaml limb map.

KXR (Kondo Kagaku) robots are built from a small catalogue of servo modules
(crotch/knee/ankle/shoulder/elbow/wrist/neck/gripper) that ``kxreus`` (the
Euslisp modular-robot toolkit these assets come from) assembles into many
different bodies -- 2 or 4 arms, 2 legs with anywhere from 2 to 5 leg DOF, with
or without a head/gripper. Every joint shares ONE real servo spec (0.656248
N*m stall, 7.48 rad/s -- the same actuator the walking-hand-rl hand uses), and
every URDF follows the same naming convention: a joint's name equals its child
link's name, and it is prefixed by which limb it belongs to (``lleg-`` /
``rleg-`` / ``larm-`` / ``rarm-`` / ``lmarm-`` / ``rmarm-`` / ``head-``).

Rather than write one robot_cfg.py per body (as walking-hand-rl does for its
single hand), this module PARSES that structure -- primarily from the
``kxreus/yamls/<name>.yaml`` limb map ``kxreus`` itself generates, with a
URDF-naming-convention fallback for a robot that has no yaml -- so a new KXR
body needs zero new code, only its name added to ``ROBOTS``. This is the
point of the exercise: the same task recipe (env_cfgs.py) trains stand-up and
walking for whichever leg/arm/head combination a robot happens to have.
"""

from __future__ import annotations

import json
import os
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from pathlib import Path

import yaml

def _default_kxreus_root() -> Path:
  """Where the kxreus URDFs/yamls live.

  Prefers a bundled copy at ``robot/kxreus/`` (this PR ships the four
  ``DEFAULT_ROBOTS`` URDFs + limb-map yamls there, ~12 MB, so the repo is
  runnable with no external checkout). ``$KXREUS_ROOT`` overrides this --
  point it at a full ``kxreus`` checkout to reach any OTHER KXR robot beyond
  the four bundled here; falls back to ``~/kxreus`` as a last resort for
  anyone who had that convention from walking-hand-rl's sibling project.
  """
  override = os.environ.get("KXREUS_ROOT")
  if override:
    return Path(override).expanduser()
  bundled = Path(__file__).resolve().parent.parent / "robot" / "kxreus"
  if (bundled / "urdfs").is_dir():
    return bundled
  return Path("~/kxreus").expanduser()


KXREUS_ROOT = _default_kxreus_root()
URDF_ROOT = KXREUS_ROOT / "urdfs"
YAML_ROOT = KXREUS_ROOT / "yamls"

# Built assets (MJCF + measured home keyframe). Defined here rather than in
# robot_cfg.py because resolving a robot's SUPPORT LIMBS -- see RobotSpec --
# needs to read home.json, and robot_cfg imports this module, not the reverse.
_REPO_ROOT = Path(os.environ.get("WALKING_KXR_ROOT", Path(__file__).resolve().parent.parent))
MJCF_ROOT = _REPO_ROOT / "robot" / "mjcf"


def mjcf_path(name: str) -> Path:
  return MJCF_ROOT / name / "{}.xml".format(name)


def home_path(name: str) -> Path:
  return MJCF_ROOT / name / "home.json"

# Every kxreus robot that passes both robot/measure_home.py (finds a stance
# where its support limbs actually carry the load) and check.py (that stance
# holds under zero action -- no drift, no tip-over, no torso contact, no
# self-penetration) as of 2026-09-23, out of the 51 leg-type candidates under
# kxreus/urdfs (kxrkamakiri has no legs; the makabe family and kxrl2w2l6a6h2
# fail measure_home's own contact check; kxrl2l7a7w, kxrl2t2l6a7h2yprb,
# kxrl2w2l5a4h2, kxrl2w2l6a5h2, kxrl2w2l6a7h2w, kxrl4b1, kxrl4c2, kxrl4c3,
# kxrl4ct2a7h2 and kxrl4r2l3 stand but then fall, self-penetrate or rest on
# the torso once held). Any OTHER directory under kxreus/urdfs with at least
# one leg also works untouched -- see `discover_robots()` -- this tuple is
# just the default training set, now every robot known to actually stand.
#
# All 11 of these were re-measured after a fix to _split_at_torso and
# _PREFIX_TO_LIMB below (2026-09-23): a torso-parented crotch/knee pair or a
# torso-chest waist joint was silently dropped from ``all_joints`` for any
# robot shaped that way, which starves the RL env of an actuator for a real
# DOF and crashes the first reward computation -- never a bad policy, always
# a hard stop before step 1, so nothing trained under the bug needs redoing.
# kxrl4ct2a7h2 is the one of the 11 that a re-measurement of the now-visible
# DOF still fails (20-degree tilt, standing on its arms alone) -- an honest
# gate result, not a leftover of the bug.
DEFAULT_ROBOTS: tuple[str, ...] = (
  "kxra6g", "kxra7g", "kxrdw4a6h2m", "kxrl2g", "kxrl2l2a6h2", "kxrl2l2a6h2m",
  "kxrl2l2a7h2", "kxrl2l5a3h2gr", "kxrl2l5a4h2g", "kxrl2l6a6h2", "kxrl2l6a6h2g",
  "kxrl2l6a6h2m", "kxrl2l6a7h2", "kxrl2l6a7h2m", "kxrl2s", "kxrl2s-60x80", "kxrl2s-70x100", "kxrl2s-50x80", "kxrl2s-40x80", "kxrl2s-50x60", "kxrl2s-40x50", "kxrl2semi2022s",
  "kxrl2t2l6a7h2d405", "kxrl4b2sn", "kxrl4b4", "kxrl4c",
  "kxrl4d", "kxrl4d1", "kxrl4d2", "kxrl4l3a3", "kxrl4n", "kxrl4r", "kxrl4r2a3",
  "kxrl4r2a3gl", "kxrl4t", "kxrl6", "kxrmw4a6h2", "kxrmw4a6h2m", "kxrmw4a7h2",
  "kxrmw4a7h2g", "kxrmw4a7h2m", "kxrow4a6h2m", "kxrroboset4",
)
# $KXR_EXTRA_ROBOTS (comma separated): more robots to register as tasks without
# editing this list -- e.g. kxreus kxr-rl.l's stance variants such as kxra6g-leg.
DEFAULT_ROBOTS = DEFAULT_ROBOTS + tuple(
  n for n in dict.fromkeys(x.strip() for x in os.environ.get("KXR_EXTRA_ROBOTS", "").split(","))
  if n and n not in DEFAULT_ROBOTS)

# All joints across the KXR catalogue share this spec (measured, see
# walking-hand-rl/walking_hand_rl/robot_cfg.py for the same number on the hand).
# Effort is NEVER inflated: only motions the real servo can produce are
# learnable, so a policy that works in sim is deployable.
JOINT_EFFORT_NM = float(os.environ.get("KXR_EFFORT", "0.656248"))
JOINT_VELOCITY_RAD_S = 7.47998

_LEG_KEY_SUFFIX = "leg"  # "lleg" / "rleg"
_SKIP_YAML_KEYS = ("angle-vector",)

# A limb that never bears weight, whatever the stance. "torso" is the waist
# DOF some bodies have (e.g. kxrl4c's torso-chest-y/-p) -- a body joint, not a
# limb with a foot, so it is never a stance candidate either.
_NON_SUPPORT_LIMBS = ("head", "torso")

# The KXR catalogue names a limb's joints for where they sit on a HUMAN
# (crotch/knee/ankle down a leg, shoulder/elbow/wrist down an arm), but the
# KINEMATIC role in a weight-bearing chain is the same either way: a proximal
# 1-3 DOF joint at the body, an optional mid hinge, an optional distal joint at
# the tip. Three of the four KXR bodies here stand on their arms as well as
# their legs (kxrl4t stands on nothing else -- its four limbs are identical
# 2-DOF outriggers), so a support limb is classified by role, not by the name
# the catalogue happens to give it.
_SEGMENT_ROLE = {
  "crotch": "hip", "shoulder": "hip",
  "knee": "knee", "elbow": "knee",
  "ankle": "ankle", "wrist": "ankle",
}
_AXIS_ROLE = {"y": "yaw", "r": "roll", "p": "pitch"}


def dof_role(joint: str) -> str:
  """``"lleg-crotch-r"`` -> ``"hip_roll"``; ``"larm-elbow-p"`` -> ``"knee"``.

  Unknown segments fall through to the segment name itself, which is what the
  posture-std table treats as "not a locomotion DOF".
  """
  parts = joint.split("-")
  segment = parts[1] if len(parts) > 2 else parts[0]
  base = _SEGMENT_ROLE.get(segment)
  if base is None:
    return segment
  if base == "knee":
    return "knee"
  axis = _AXIS_ROLE.get(joint.rsplit("-", 1)[-1])
  return base if axis is None else "{}_{}".format(base, axis)


def is_wheel_joint(joint: str) -> bool:
  """A continuously rotating wheel: kxreus names its axis ``:w``.

  ``lleg-crotch-w`` (kxrmw4's mecanum wheel), ``larm-shoulder-w`` (kxrl4r's
  steered wheel at a limb tip). These are velocity-driven, not position-driven:
  a position target around the home angle can only rock a wheel back and
  forth, which is why every wheeled "walk" policy trained before this measured
  a stride of ~0 m and learned to stand still.
  """
  return joint.endswith("-w")


@dataclass
class LimbSpec:
  joints: tuple[str, ...]  # base -> tip, KXR convention: joint name == child link name

  @property
  def foot_link(self) -> str:
    """The terminal link of a leg chain -- ankle if the leg has one, else knee."""
    return self.joints[-1]


@dataclass
class RobotSpec:
  name: str
  urdf_path: Path
  torso_link: str
  legs: dict[str, LimbSpec]        # "lleg" / "rleg" -> chain
  upper: dict[str, LimbSpec]       # arms / mid-arms / head, whatever exists
  all_joints: tuple[str, ...]      # every actuated joint, legs first then upper
  # Limbs the robot's MEASURED home stance actually stands on, in sorted key
  # order. Recorded by measure_home.py from which limb tips carry ground load;
  # falls back to the legs for a home.json measured before that was recorded.
  support: dict[str, LimbSpec]
  # First joint of each limb -> its URDF origin in the torso frame. Only the
  # x sign is used (front limb vs rear limb), to place limbs in a gait cycle.
  limb_root_xyz: dict[str, tuple[float, float, float]]

  @property
  def foot_links(self) -> tuple[str, ...]:
    return tuple(leg.foot_link for leg in self.legs.values())

  @property
  def support_links(self) -> tuple[str, ...]:
    """Terminal link of every support limb -- the "feet", whether or not the
    catalogue calls that limb a leg."""
    return tuple(limb.foot_link for limb in self.support.values())

  @property
  def wheel_joints(self) -> tuple[str, ...]:
    return tuple(j for j in self.all_joints if is_wheel_joint(j))

  @property
  def legged_support(self) -> dict[str, LimbSpec]:
    """Support limbs that step (no wheel anywhere in the chain) -- the only
    ones the gait clock, foot clearance and foot slip terms make sense for.
    A rolling wheel is in contact all the time and its tip slides by design."""
    return {k: v for k, v in self.support.items()
            if not any(is_wheel_joint(j) for j in v.joints)}

  @staticmethod
  def _dof_names(limbs: dict[str, LimbSpec]) -> dict[str, str]:
    return {j: dof_role(j) for limb in limbs.values() for j in limb.joints}

  @property
  def leg_dof_names(self) -> dict[str, str]:
    """joint name -> DOF role (hip_yaw/hip_roll/hip_pitch/knee/ankle_pitch/
    ankle_roll), for the limbs kxreus calls legs."""
    return self._dof_names(self.legs)

  @property
  def support_dof_names(self) -> dict[str, str]:
    """Same, over every SUPPORT limb -- so an arm the robot stands on gets its
    shoulder classified as a hip and regularized like one."""
    return self._dof_names(self.support)

  def gait_offsets(self, limbs: dict[str, LimbSpec] | None = None) -> list[float]:
    """Contact-phase offset per support limb, in ``support`` key order.

    A checkerboard over (row along the body, side): neighbours fore-aft and
    neighbours left-right are always in opposite halves of the cycle. That is
    one rule for every body here -- two legs give left/right antiphase, four
    limbs give the diagonal trot, and six give the alternating tripod
    (front-left, mid-right, rear-left together), each falling out of the same
    parity without a per-morphology table. Rows are the distinct fore-aft
    positions the support limbs attach at.
    """
    limbs = self.support if limbs is None else limbs
    xs = [self.limb_root_xyz[limb.joints[0]][0] for limb in limbs.values()]
    rows: list[float] = []
    for x in sorted(xs):
      if not rows or x - rows[-1] > 1e-6:
        rows.append(x)
    offsets = []
    for key, x in zip(limbs, xs):
      row = next(i for i, r in enumerate(rows) if abs(x - r) <= 1e-6)
      # Parity chosen so the rear-left limb is at 0.0, which keeps every
      # previously trained robot's offsets byte-identical to what it saw.
      offsets.append(0.0 if (row + int(key.startswith("l"))) % 2 == 1 else 0.5)
    return offsets


def _urdf_root_link(urdf_path: Path) -> str:
  """The one link that is never a joint's child -- the floating base."""
  tree = ET.parse(urdf_path)
  robot = tree.getroot()
  children = {j.find("child").get("link") for j in robot.iter("joint")}
  links = [link.get("name") for link in robot.findall("link")]
  roots = [name for name in links if name not in children]
  if len(roots) != 1:
    raise ValueError("{}: expected exactly one root link, found {}".format(urdf_path, roots))
  return roots[0]


def _urdf_joint_origins(urdf_path: Path) -> dict[str, tuple[float, float, float]]:
  """joint name -> its ``<origin xyz>`` in the PARENT link's frame. A limb's
  first joint hangs off the torso, so those origins are directly comparable
  across limbs (which is all ``gait_offsets`` needs)."""
  robot = ET.parse(urdf_path).getroot()
  origins: dict[str, tuple[float, float, float]] = {}
  for joint in robot.findall("joint"):
    node = joint.find("origin")
    xyz = None if node is None else node.get("xyz")
    origins[joint.get("name")] = (
      (0.0, 0.0, 0.0) if xyz is None else tuple(float(v) for v in xyz.split()))
  return origins


def _urdf_joint_parents(urdf_path: Path) -> dict[str, str]:
  robot = ET.parse(urdf_path).getroot()
  return {j.get("name"): j.find("parent").get("link") for j in robot.findall("joint")}


def _split_at_torso(limbs: dict[str, LimbSpec], parents: dict[str, str],
                    torso_link: str) -> dict[str, LimbSpec]:
  """One limb per chain ROOTED AT THE TORSO.

  kxreus's limb-map yaml files a mid-arm under the arm next to it: kxrl6's
  ``larm`` entry lists larm-shoulder-y/-p, larm-elbow-p and then lmarm-
  shoulder-y/-r, lmarm-elbow-r -- six joints, read here as one 6-DOF arm whose
  tip is lmarm-elbow-r. The URDF says otherwise: lmarm-shoulder-y's parent is
  the TORSO, at x=0 between the arm and the leg. kxrl6 has six limbs of three
  joints each, and the yaml's own ``larm-end-coords`` (parent larm-elbow-p)
  agrees. Read as one limb, the real arm tip is treated as a mid-chain link,
  the robot is stood on four limbs, and two perfectly good legs never touch
  the floor. So a limb is split wherever a joint after the first hangs off the
  torso AND that joint's own prefix names a DIFFERENT limb -- kxrmw4a6h2 and
  the rest of that family instead have lleg-crotch-w and lleg-knee-w each
  independently parented at the torso (a parallel, not serial, 2-DOF leg), so
  a naive "torso-parented -> new chain" rule split them into two chains that
  both derived the SAME name ("lleg"), and the second silently overwrote the
  first in ``out`` -- one whole DOF vanishing from ``all_joints`` with no
  error until a downstream reward tensor's shape didn't match the model's.
  Requiring the derived name to actually differ keeps both cases working:
  lmarm still splits off larm (different prefix), while lleg's two torso-
  parented joints now stay one limb (same prefix, nothing to split).
  """
  out: dict[str, LimbSpec] = {}
  for key, limb in limbs.items():
    chains: list[list[str]] = []
    for joint in limb.joints:
      at_torso = parents.get(joint) == torso_link
      new_name = joint.split("-", 1)[0]
      if not chains or (at_torso and new_name != key):
        chains.append([joint])
      else:
        chains[-1].append(joint)
    for chain in chains:
      name = key if chain[0] == limb.joints[0] else chain[0].split("-", 1)[0]
      out[name] = LimbSpec(joints=tuple(chain))
  return out


def _urdf_joint_names(urdf_path: Path) -> list[str]:
  tree = ET.parse(urdf_path)
  robot = tree.getroot()
  return [j.get("name") for j in robot.findall("joint") if j.get("type") != "fixed"]


def _limbs_from_yaml(yaml_path: Path) -> dict[str, LimbSpec]:
  with yaml_path.open() as f:
    doc = yaml.safe_load(f)
  limbs: dict[str, LimbSpec] = {}
  for key, value in doc.items():
    if key in _SKIP_YAML_KEYS or key.endswith("-end-coords"):
      continue
    if not isinstance(value, list):
      continue
    joints = tuple(list(entry.keys())[0] for entry in value)
    if joints:
      limbs[key] = LimbSpec(joints=joints)
  return limbs


# Fallback when a robot has no kxreus yaml: bucket joints by the prefix before
# the first "-", which is exactly the limb tag every KXR URDF joint carries.
_PREFIX_TO_LIMB = {
  "lleg": "lleg", "rleg": "rleg",
  "larm": "larm", "rarm": "rarm",
  "lmarm": "lmarm", "rmarm": "rmarm",
  "head": "head", "torso": "torso",
}


def _limbs_from_urdf_naming(joint_names: list[str]) -> dict[str, LimbSpec]:
  buckets: dict[str, list[str]] = {}
  for name in joint_names:
    prefix = name.split("-", 1)[0]
    limb = _PREFIX_TO_LIMB.get(prefix)
    if limb is None:
      continue
    buckets.setdefault(limb, []).append(name)
  return {k: LimbSpec(joints=tuple(v)) for k, v in buckets.items()}


def support_candidates(limbs: dict[str, LimbSpec]) -> dict[str, LimbSpec]:
  """Every limb that could conceivably carry weight -- i.e. all but the head.

  measure_home.py searches stances over these; whichever tips end up loaded
  become the robot's support set.
  """
  return {k: v for k, v in sorted(limbs.items())
          if v.joints and not k.startswith(_NON_SUPPORT_LIMBS)}


def _support_limbs(name: str, limbs: dict[str, LimbSpec],
                   legs: dict[str, LimbSpec]) -> dict[str, LimbSpec]:
  """The limbs measure_home.py found carrying ground load in the home stance.

  A home.json written before support limbs were measured has no such record;
  those robots keep their previous behaviour of treating exactly the legs as
  the gait limbs.
  """
  path = home_path(name)
  if not path.exists():
    return {k: legs[k] for k in sorted(legs)}
  with path.open() as f:
    keys = json.load(f).get("support_limbs")
  if not keys:
    return {k: legs[k] for k in sorted(legs)}
  missing = [k for k in keys if k not in limbs]
  if missing:
    raise ValueError(
      "{}: home.json lists support limbs {} that the URDF does not have "
      "(have {}) -- re-run robot/measure_home.py {}".format(
        name, missing, sorted(limbs), name))
  return {k: limbs[k] for k in sorted(keys)}


def load_robot_spec(name: str) -> RobotSpec:
  urdf_path = URDF_ROOT / name / "urdf" / "{}.urdf".format(name)
  if not urdf_path.exists():
    raise FileNotFoundError(
      "{} not found -- is {} a directory under {}?".format(urdf_path, name, URDF_ROOT))

  yaml_path = YAML_ROOT / "{}.yaml".format(name)
  if yaml_path.exists():
    limbs = _limbs_from_yaml(yaml_path)
  else:
    limbs = _limbs_from_urdf_naming(_urdf_joint_names(urdf_path))

  torso_link = _urdf_root_link(urdf_path)
  limbs = _split_at_torso(limbs, _urdf_joint_parents(urdf_path), torso_link)

  legs = {k: v for k, v in limbs.items() if k.endswith(_LEG_KEY_SUFFIX)}
  if not legs:
    raise ValueError("{}: no leg limb found (have {}) -- not a leg-type robot".format(
      name, sorted(limbs)))
  upper = {k: v for k, v in limbs.items() if k not in legs}

  all_joints = tuple(j for limb in limbs.values() for j in limb.joints)

  return RobotSpec(
    name=name,
    urdf_path=urdf_path,
    torso_link=torso_link,
    legs=legs,
    upper=upper,
    all_joints=all_joints,
    support=_support_limbs(name, limbs, legs),
    limb_root_xyz=_urdf_joint_origins(urdf_path),
  )


def discover_robots() -> tuple[str, ...]:
  """Every directory under kxreus/urdfs that parses as a leg-type robot."""
  found = []
  if not URDF_ROOT.is_dir():
    return ()
  for d in sorted(URDF_ROOT.iterdir()):
    if not (d / "urdf" / "{}.urdf".format(d.name)).exists():
      continue
    try:
      load_robot_spec(d.name)
    except Exception:
      continue
    found.append(d.name)
  return tuple(found)


if __name__ == "__main__":
  import sys

  names = sys.argv[1:] or list(DEFAULT_ROBOTS)
  for name in names:
    spec = load_robot_spec(name)
    print("{}: torso={} legs={} upper_limbs={} n_joints={}".format(
      spec.name, spec.torso_link, {k: v.joints for k, v in spec.legs.items()},
      sorted(spec.upper), len(spec.all_joints)))
    print("  stands on {} -> feet={} gait_offsets={}".format(
      list(spec.support), spec.support_links, spec.gait_offsets()))
