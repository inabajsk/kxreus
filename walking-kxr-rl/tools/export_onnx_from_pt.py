#!/usr/bin/env python3
"""Export policy.onnx from an already-trained .pt checkpoint.

For when a checkpoint's own training run never produced an onnx itself (an
imported/foreign checkpoint -- e.g. one copied in from walking-hand-rl) --
uses mjlab's own MjlabOnPolicyRunner.export_policy_to_onnx(), the exact same
call a normal training run makes at its own end, rather than reimplementing
the network/export logic here.

    uv run tools/export_onnx_from_pt.py kxrl4d walk \
        policies/kxrl4d_walk_walking-hand-rl.pt /tmp/kxrl4d_walk_ref.onnx
"""

import argparse
import os
import sys
from dataclasses import asdict

_REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, _REPO_ROOT)

import kxr_rl  # noqa: F401,E402
import kxr_rl.tasks as tasks  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("robot")
    parser.add_argument("mode", choices=("walk", "getup"))
    parser.add_argument("checkpoint")
    parser.add_argument("out_onnx")
    args = parser.parse_args()

    from mjlab.envs import ManagerBasedRlEnv
    from mjlab.rl import MjlabOnPolicyRunner, RslRlVecEnvWrapper
    from mjlab.tasks.registry import load_env_cfg, load_rl_cfg, load_runner_cls

    import kxr_rl.tasks  # noqa: F401  (registers <Robot>-Walk / -Getup)

    task = tasks.task_id(args.robot, args.mode)
    device = "cpu"

    env_cfg = load_env_cfg(task, play=True)
    env_cfg.scene.num_envs = 1
    agent_cfg = load_rl_cfg(task)

    env = ManagerBasedRlEnv(cfg=env_cfg, device=device, render_mode=None)
    wrapped = RslRlVecEnvWrapper(env, clip_actions=agent_cfg.clip_actions)

    runner_cls = load_runner_cls(task) or MjlabOnPolicyRunner
    runner = runner_cls(wrapped, asdict(agent_cfg), device=device)
    runner.load(args.checkpoint, load_cfg={"actor": True}, strict=True,
                map_location=device)

    out_dir = os.path.dirname(os.path.abspath(args.out_onnx)) or "."
    out_name = os.path.basename(args.out_onnx)
    runner.export_policy_to_onnx(out_dir, out_name)
    print("wrote", os.path.join(out_dir, out_name))


if __name__ == "__main__":
    main()
