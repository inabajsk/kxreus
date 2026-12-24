#!/usr/bin/env python3
"""Scripted omnidirectional evaluation of a KXR walk policy (+ optional video).

    KXR_OMNI_RANGE=0.3 uv run tools/omni_eval.py --robot kxrl4d \
        --checkpoint logs/rsl_rl/kxrl4d_walk/<run>/model_2999.pt \
        --video out/kxrl4d_omni.mp4 --label "iter 3000"

    # statistics only, 128 robots at once, on a 15 deg slope
    ... --num-envs 128 --terrain slope_up --difficulty 0.7 --json out/x.json

Drives the SAME command sequence through every policy -- forward, back, left,
right, diagonal, turn left, turn right, stop -- overriding the task's own
random command sampler, and measures, per segment, the body-frame velocity the
robot actually achieved against what it was told, plus how many robots fell
(the task's own fell_over / torso_down terminations). The video is a tracking
camera with the current command written on each frame.
"""

import argparse
import json
import os
import sys

import numpy as np
import torch

_TOOLS = os.path.dirname(os.path.abspath(__file__))
_REPO = os.path.dirname(_TOOLS)
sys.path.insert(0, _REPO)

import kxr_rl  # noqa: F401,E402
from kxr_rl.robot_cfg import home_path  # noqa: E402

SEGMENT_S = 3.0
SETTLE_S = 1.0  # ignore the first second of each segment when averaging


def schedule(v: float, w: float = 0.3):
  s = 0.8 * v
  d = s / np.sqrt(2.0)
  return [
    ("FORWARD", s, 0.0, 0.0), ("BACKWARD", -s, 0.0, 0.0),
    ("LEFT", 0.0, s, 0.0), ("RIGHT", 0.0, -s, 0.0),
    ("DIAGONAL", d, d, 0.0), ("TURN LEFT", 0.0, 0.0, 0.8 * w),
    ("TURN RIGHT", 0.0, 0.0, -0.8 * w), ("STOP", 0.0, 0.0, 0.0),
  ]


def build(task, checkpoint, num_envs, terrain, difficulty, device):
  from dataclasses import asdict

  from mjlab.envs import ManagerBasedRlEnv
  from mjlab.rl import MjlabOnPolicyRunner, RslRlVecEnvWrapper
  from mjlab.tasks.registry import load_env_cfg, load_rl_cfg, load_runner_cls

  import kxr_rl.tasks  # noqa: F401

  env_cfg = load_env_cfg(task, play=True)
  env_cfg.scene.num_envs = num_envs
  twist = env_cfg.commands["twist"]
  twist.resampling_time_range = (1e9, 1e9)
  twist.rel_standing_envs = 0.0
  if terrain != "flat":
    from kxr_rl.terrain import kxr_terrain_cfg
    env_cfg.scene.terrain.terrain_type = "generator"
    env_cfg.scene.terrain.terrain_generator = (
      kxr_terrain_cfg(difficulty_range=(difficulty, difficulty), equal=True, tile=2.5)
      if terrain == "mixed" else
      kxr_terrain_cfg(only=terrain, difficulty_range=(difficulty, difficulty), tile=2.5))
    env_cfg.scene.terrain.max_init_terrain_level = None
    env_cfg.events.pop("randomize_terrain", None)
  else:
    env_cfg.scene.terrain.terrain_type = "plane"
    env_cfg.scene.terrain.terrain_generator = None
    env_cfg.events.pop("randomize_terrain", None)
  env_cfg.curriculum = {}
  if num_envs > 1:
    # spread the robots out so they do not collide with each other's paths
    env_cfg.scene.env_spacing = 2.0
  agent_cfg = load_rl_cfg(task)
  env = ManagerBasedRlEnv(cfg=env_cfg, device=device, render_mode=None)
  wrapped = RslRlVecEnvWrapper(env, clip_actions=agent_cfg.clip_actions)
  runner_cls = load_runner_cls(task) or MjlabOnPolicyRunner
  runner = runner_cls(wrapped, asdict(agent_cfg), device=device)
  runner.load(checkpoint, load_cfg={"actor": True}, strict=True, map_location=device)
  return env, wrapped, runner.get_inference_policy(device=device), env_cfg


def main():
  p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
  p.add_argument("--robot", required=True)
  p.add_argument("--checkpoint", type=os.path.abspath, required=True)
  p.add_argument("--task-mode", default="walk", choices=("walk", "rough"))
  p.add_argument("--num-envs", type=int, default=1)
  p.add_argument("--terrain", default="flat")
  p.add_argument("--difficulty", type=float, default=0.5)
  p.add_argument("--video", default=None)
  p.add_argument("--label", default="")
  p.add_argument("--json", default=None)
  p.add_argument("--width", type=int, default=480)
  p.add_argument("--height", type=int, default=360)
  p.add_argument("--fps", type=int, default=25)
  p.add_argument("--device", default="cuda:0")
  args = p.parse_args()
  os.environ.setdefault("MUJOCO_GL", "egl")

  import kxr_rl.tasks as tasks
  task = tasks.task_id(args.robot, args.task_mode)
  with home_path(args.robot).open() as f:
    home_h = float(json.load(f)["base_height"])

  env, wrapped, policy, env_cfg = build(task, args.checkpoint, args.num_envs,
                                        args.terrain, args.difficulty, args.device)
  twist_cfg = env_cfg.commands["twist"]
  v = max(abs(twist_cfg.ranges.lin_vel_y[1]), abs(twist_cfg.ranges.lin_vel_x[1]))
  if twist_cfg.ranges.lin_vel_y[1] <= 0.0:
    v = abs(twist_cfg.ranges.lin_vel_x[1])  # a forward-only policy: same speed, it will just fail sideways
  # play cfg pins lin_vel_x to v_max; the omni training range is what we want
  omni = float(os.environ.get("KXR_OMNI_RANGE", "0") or 0)
  if omni > 0:
    from kxr_rl.env_cfgs import kxr_env_cfg
    tr = kxr_env_cfg(args.robot, "walk").commands["twist"].ranges
    v = abs(tr.lin_vel_y[1]) or v
  segs = schedule(v)
  term = env.command_manager.get_term("twist")
  robot = env.scene["robot"]
  dt = env.step_dt
  n_seg = int(round(SEGMENT_S / dt))
  n_settle = int(round(SETTLE_S / dt))

  renderer = writer = cam = None
  if args.video:
    import imageio.v2 as imageio
    import mujoco
    from PIL import Image, ImageDraw, ImageFont
    os.makedirs(os.path.dirname(os.path.abspath(args.video)), exist_ok=True)
    model = env.sim.mj_model
    data = mujoco.MjData(model)
    model.vis.global_.offwidth = max(model.vis.global_.offwidth, args.width)
    model.vis.global_.offheight = max(model.vis.global_.offheight, args.height)
    renderer = mujoco.Renderer(model, height=args.height, width=args.width)
    cam = mujoco.MjvCamera()
    cam.type = mujoco.mjtCamera.mjCAMERA_FREE
    cam.azimuth = 135.0
    cam.elevation = -28.0
    cam.distance = 0.25 + 4.0 * home_h
    writer = imageio.get_writer(args.video, fps=args.fps, macro_block_size=8)
    try:
      font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 18)
      small = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 14)
    except OSError:
      font = small = ImageFont.load_default()
    stride = max(1, int(round(1.0 / (args.fps * dt))))

  # ---- self-collision probe (left leg vs right leg collision geoms) ----
  import mujoco as _mj
  _m = env.sim.mj_model; _d = _mj.MjData(_m)
  _names = [_mj.mj_id2name(_m, _mj.mjtObj.mjOBJ_GEOM, g) or "" for g in range(_m.ngeom)]
  _coll = [g for g in range(_m.ngeom) if _m.geom_contype[g] > 1]
  _pairs = []
  for _i, _a in enumerate(_coll):
    for _b in _coll[_i + 1:]:
      if _m.geom_contype[_a] == _m.geom_contype[_b]:
        continue
      _ba, _bb = _m.geom_bodyid[_a], _m.geom_bodyid[_b]
      if _m.body_parentid[_ba] == _bb or _m.body_parentid[_bb] == _ba:
        continue
      _pairs.append((_a, _b))
  _L = _R = _coll
  print("selfcol: %d collision geoms, %d cross-limb pairs" % (len(_coll), len(_pairs)))
  _ft = np.zeros(6)
  def _probe():
    _d.qpos[:] = env.sim.data.qpos[0].cpu().numpy()
    _mj.mj_kinematics(_m, _d)
    best = (1.0, None)
    for a, b in _pairs:
      dd = _mj.mj_geomDistance(_m, _d, a, b, 0.05, _ft)
      if dd < best[0]:
        best = (dd, (_names[a], _names[b]))
    return best
  selfcol = {}
  _home = _probe(); print("selfcol HOME pose: min dist %+.4f m %s" % _home)
  _d.qpos[:] = env.sim.data.qpos[0].cpu().numpy(); _mj.mj_kinematics(_m, _d)
  _lk = {}
  for a_, b_ in _pairs:
    la = _names[a_].split("/")[-1].rsplit("_collision",1)[0]; lb = _names[b_].split("/")[-1].rsplit("_collision",1)[0]
    dd = _mj.mj_geomDistance(_m, _d, a_, b_, 0.2, _ft)
    k = (la, lb); _lk[k] = min(_lk.get(k, 9), dd)
  for k, v in sorted(_lk.items(), key=lambda x: x[1])[:12]: print("selfcol HOME %-18s %-18s %+.4f" % (k[0], k[1], v))
  if os.environ.get("SELFCOL_HOME_ONLY"): raise SystemExit(0)
  _allpen = []
  obs = wrapped.get_observations()
  if isinstance(obs, tuple):
    obs = obs[0]
  results = []
  traj = []
  falls_total = torch.zeros(args.num_envs, dtype=torch.bool, device=env.device)
  step = 0
  with torch.inference_mode():
    for name, vx, vy, wz in segs:
      cmd = torch.tensor([vx, vy, wz], device=env.device)
      vel = []
      falls = torch.zeros(args.num_envs, dtype=torch.bool, device=env.device)
      for i in range(n_seg):
        term.vel_command_b[:] = cmd
        out = wrapped.step(policy(obs))
        obs = out[0]
        term.vel_command_b[:] = cmd
        tm = env.termination_manager
        fell = tm.terminated & ~tm.time_outs
        falls |= fell
        if i >= n_settle:
          lv = robot.data.root_link_lin_vel_b[:, :2]
          av = robot.data.root_link_ang_vel_b[:, 2:3]
          vel.append(torch.cat([lv, av], dim=1).cpu().numpy())
        _dd, _pp = _probe()
        _sc = selfcol.setdefault(name, {"n": 0, "pen": 0, "min": 1.0, "pair": None, "depth_sum": 0.0})
        _sc["n"] += 1
        if _dd < 0:
          _sc["pen"] += 1; _sc["depth_sum"] += -_dd
        _allpen.append(float(_dd))
        if _dd < _sc["min"]:
          _sc["min"] = float(_dd); _sc["pair"] = _pp
        pos = robot.data.root_link_pos_w[0].cpu().numpy()
        traj.append([float(pos[0] - env.scene.env_origins[0, 0]), float(pos[1] - env.scene.env_origins[0, 1]), name])
        if renderer is not None and step % stride == 0:
          data.qpos[:] = env.sim.data.qpos[0].cpu().numpy()
          data.qvel[:] = env.sim.data.qvel[0].cpu().numpy()
          mujoco.mj_forward(model, data)
          cam.lookat[:] = [float(data.qpos[0]), float(data.qpos[1]), float(data.qpos[2]) * 0.6]
          renderer.update_scene(data, camera=cam)
          img = Image.fromarray(renderer.render())
          d = ImageDraw.Draw(img)
          d.rectangle([0, 0, args.width, 50], fill=(20, 28, 40))
          d.text((10, 4), "{}  {}".format(args.robot, args.label), font=small, fill=(200, 210, 225))
          d.text((10, 24), "{}  vx{:+.2f} vy{:+.2f} m/s  wz{:+.2f}".format(
            name, vx, vy, wz), font=font, fill=(255, 170, 60))
          writer.append_data(np.asarray(img))
        step += 1
      vel = np.concatenate(vel, axis=0) if vel else np.zeros((1, 3))
      mean = vel.reshape(-1, args.num_envs, 3).mean(axis=0)  # per robot
      err_xy = np.linalg.norm(mean[:, :2] - np.array([vx, vy]), axis=1)
      err_w = np.abs(mean[:, 2] - wz)
      falls_total |= falls
      results.append({
        "segment": name, "cmd": [vx, vy, wz],
        "achieved_mean": mean.mean(axis=0).round(4).tolist(),
        "err_xy_mean": float(err_xy.mean()), "err_yaw_mean": float(err_w.mean()),
        "fall_rate": float(falls.float().mean()),
        "err_xy_env": err_xy,
      })

  if writer is not None:
    writer.close()
  by_terrain = {}
  if args.terrain == "mixed":
    from kxr_rl.terrain import kxr_terrain_cfg
    names = list(kxr_terrain_cfg(equal=True).sub_terrains)
    types = env.scene.terrain.terrain_types.cpu().numpy()
    fell = falls_total.cpu().numpy()
    for i, n in enumerate(names):
      m = types == i
      by_terrain[n] = {"n": int(m.sum()), "fall_rate": float(fell[m].mean()) if m.any() else None,
                       "err_xy": float(np.mean([r["err_xy_env"][m].mean() for r in results[:5]])) if m.any() else None}
  for r in results:
    r.pop("err_xy_env", None)
  summary = {
    "robot": args.robot, "checkpoint": args.checkpoint, "terrain": args.terrain,
    "difficulty": args.difficulty, "num_envs": args.num_envs, "v_cmd": 0.8 * v,
    "fall_rate_any": float(falls_total.float().mean()),
    "err_xy_mean": float(np.mean([r["err_xy_mean"] for r in results[:5]])),
    "err_yaw_mean": float(np.mean([r["err_yaw_mean"] for r in results[5:7]])),
    "segments": results,
    "selfcol": selfcol,
    "selfcol_all": _allpen,
    "by_terrain": by_terrain,
  }
  if args.json:
    os.makedirs(os.path.dirname(os.path.abspath(args.json)), exist_ok=True)
    with open(args.json, "w") as f:
      json.dump({**summary, "trajectory": traj[::4]}, f, indent=1)
  print(json.dumps({k: v for k, v in summary.items() if k != "segments"}))
  for r in results:
    print("  {:10s} cmd {} got {} err_xy {:.3f} err_w {:.3f} fall {:.2f}".format(
      r["segment"], r["cmd"], r["achieved_mean"], r["err_xy_mean"], r["err_yaw_mean"], r["fall_rate"]))


if __name__ == "__main__":
  main()
