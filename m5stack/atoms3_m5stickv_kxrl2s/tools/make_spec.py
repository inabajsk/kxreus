#!/usr/bin/env python3
"""Write deploy_spec.json + calibration.yaml for one kxrl2s-series robot.

    make_spec.py <variant> [--mjcf-root DIR] [--out spec/<variant>]

<variant> is "kxrl2s" or a foot-size variant "kxrl2s-xx" whose MJCF lives in
walking-kxr-rl/robot/mjcf/<variant>/ (same 30 joints, same servo wiring --
only the feet differ). The two files are what tools/export_policy.py needs to
bake a trained walking-kxr-rl actor into lib/policy/policy_spec_*.h /
policy_weights_*.h:

* deploy_spec.json -- the policy side, all read from the training setup:
  joint order (MJCF order, = the actor's action order), home pose (home.json,
  arms abducted 0.3 rad), joint limits (MJCF ranges), observation layout
  (walking-kxr-rl "actor" group: base_ang_vel 3, projected_gravity 3,
  command 3, phase 2, joint_pos N, joint_vel N, actions N), action scale 0.25,
  phase period 0.6 s / stand threshold 0.1 (upstream mdp.phase), the trained
  command band, and the home base orientation (stance gravity).
* calibration.yaml -- the board side. servo_direction is all +1 on purpose:
  export_policy.py refuses anything else, because the firmware applies the
  per-joint direction itself (kServoDirectionKxrl2S in policy.cpp, transcribed
  from rcb4robotconfig.l's "kxrl2s" entry -- see SERVO_MAP below).

Servo ids come from rcb4robotconfig.l's "kxrl2s" entry. The two grippers are
each one servo driving gripper-r and gripper2-r together at -1/2 ratio; the
walking policy has no use for them, so both gripper joints are left unwired
(id 255) and simply hold their home angle in the observation.
"""
import argparse, json, math, pathlib, sys

# joint -> (servo id, direction), rcb4robotconfig.l "kxrl2s" (line ~5269)
SERVO_MAP = {
    "rarm-shoulder-p": (2, 1), "larm-shoulder-p": (3, -1),
    "rarm-shoulder-r": (4, 1), "larm-shoulder-r": (5, -1),
    "rarm-elbow-p": (6, 1), "larm-elbow-p": (7, 1),
    "rleg-crotch-r": (8, 1), "lleg-crotch-r": (9, 1),
    "rleg-crotch-p": (10, -1), "lleg-crotch-p": (11, -1),
    "rleg-knee-p": (12, 1), "lleg-knee-p": (13, 1),
    "rleg-ankle-p": (14, -1), "lleg-ankle-p": (15, -1),
    "rleg-ankle-r": (16, -1), "lleg-ankle-r": (17, -1),
    "rarm-gripper-r": (255, -1), "larm-gripper-r": (255, -1),   # servo 18/19, see above
    "rarm-gripper2-r": (255, -1), "larm-gripper2-r": (255, -1),
    "rarm-shoulder-y": (22, -1), "larm-shoulder-y": (23, -1),
    "rleg-crotch-y": (24, 1), "lleg-crotch-y": (25, 1),
    "rarm-wrist-p": (26, -1), "larm-wrist-p": (27, -1),
    "rarm-wrist-r": (28, -1), "larm-wrist-r": (29, -1),
    "head-neck-y": (32, -1), "head-neck-p": (33, -1),
}

def main():
    here = pathlib.Path(__file__).resolve().parent.parent
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("variant")
    ap.add_argument("--mjcf-root", default=str(here.parent.parent / "walking-kxr-rl/robot/mjcf"))
    ap.add_argument("--omni-range", type=float, default=0.3)
    ap.add_argument("--out", default=None)
    a = ap.parse_args()
    import mujoco
    d = pathlib.Path(a.mjcf_root) / a.variant
    m = mujoco.MjModel.from_xml_path(str(d / f"{a.variant}.xml"))
    home = json.loads((d / "home.json").read_text())
    joints = [mujoco.mj_id2name(m, mujoco.mjtObj.mjOBJ_JOINT, j)
              for j in range(m.njnt) if m.jnt_type[j] != mujoco.mjtJoint.mjJNT_FREE]
    missing = [j for j in joints if j not in SERVO_MAP]
    if missing:
        sys.exit(f"no servo mapping for {missing}")
    n = len(joints)
    rng = [[float(m.jnt_range[mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_JOINT, j)][0]),
            float(m.jnt_range[mujoco.mj_name2id(m, mujoco.mjtObj.mjOBJ_JOINT, j)][1])] for j in joints]
    layout, at = [], 0
    for name, dim in [("base_ang_vel", 3), ("projected_gravity", 3), ("command", 3),
                      ("phase", 2), ("joint_pos", n), ("joint_vel", n), ("actions", n)]:
        layout.append({"name": name, "start": at, "dim": dim}); at += dim
    # walking-kxr-rl caps the omni band at the robot's own stride-derived v_max
    # (env_cfgs.effective_omni_range); kxrl2s's v_max is above 0.3.
    v = a.omni_range
    spec = {
        "task": f"{a.variant.title()}-Walk (walking-kxr-rl, omni)",
        "obs_dim": at, "action_dim": n, "joint_names": joints,
        "action_scale": 0.25, "phase_period_s": 0.6, "phase_stand_threshold": 0.1,
        "joint_limits_rad": rng,
        "home_joint_pos_rad": [float(home["joint_pos"][j]) for j in joints],
        "servo_ids": [SERVO_MAP[j][0] for j in joints],
        "obs_layout": layout,
        # Forward-only fields the compiled actor still carries; the omni band
        # itself (vx, vy +-omniV, wz +-0.3) is applied by the firmware for
        # "omni" policies -- see policy::omniV().
        "command_ranges_trained": {"lin_vel_x": [-v, v], "ang_vel_z": [-0.3, 0.3],
                                   "standing_env_fraction": 0.1},
        "home_base": {"quat_wxyz": home["base_quat"]},
        "frames": {"R_root_to_gyro": [[1, 0, 0], [0, 1, 0], [0, 0, 1]]},
    }
    calib = ("# board side, see make_spec.py\n"
             "control_hz: 50\nservo_frame_count: 6\nhome_frame_count: 200\n"
             "servo_stretch: 90\njoint_vel_window_s: 0.08\n"
             f"servo_direction: [{', '.join(['1'] * n)}]\n"
             f"servo_offset_deg: [{', '.join(['0'] * n)}]\n")
    out = pathlib.Path(a.out or here / "spec" / a.variant)
    out.mkdir(parents=True, exist_ok=True)
    (out / "deploy_spec.json").write_text(json.dumps(spec, indent=1))
    (out / "calibration.yaml").write_text(calib)
    dirs = [SERVO_MAP[j][1] for j in joints]
    (out / "servo_direction.txt").write_text(
        "// paste into policy.cpp kServoDirection (joint order of deploy_spec.json)\n"
        + ", ".join(str(x) for x in dirs) + "\n")
    print(f"{a.variant}: obs {at}, act {n} -> {out}")

if __name__ == "__main__":
    main()
