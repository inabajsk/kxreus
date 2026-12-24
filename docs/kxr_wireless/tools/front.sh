#!/bin/bash
export PATH=$HOME/.local/bin:$PATH KXREUS_ROOT=$HOME/kxr_wireless_sim/kxreus_assets KXR_OMNI_RANGE=0.3 WANDB_MODE=disabled MUJOCO_GL=egl CUDA_VISIBLE_DEVICES=1
mkdir -p ~/kxr_wireless_sim/walking-kxr-rl/out/sc
cd ~/kxr_wireless_sim/wkr_old && .venv/bin/python tools/omni_eval_cam.py --robot kxrl2g --checkpoint ../dist/kxrl2g/kxrl2g_walk_omni_v3.pt --video ../walking-kxr-rl/out/sc/front_v3.mp4 --label "BEFORE: omni-v3, self-collision OFF" --azimuth 180 --elevation -8 --cam-dist 0.75 --width 640 --height 480 --fps 25 > ../walking-kxr-rl/out/sc/front_v3.log 2>&1; echo v3 rc=$?
cd ~/kxr_wireless_sim/walking-kxr-rl && .venv/bin/python tools/omni_eval_cam.py --robot kxrl2g --checkpoint ../dist/kxrl2g/kxrl2g_free_11495.pt --video out/sc/front_free.mp4 --label "AFTER: collision-free re-train, self-collision ON" --azimuth 180 --elevation -8 --cam-dist 0.75 --width 640 --height 480 --fps 25 > out/sc/front_free.log 2>&1; echo free rc=$?
