#!/bin/bash
cd ~/kxr_wireless_sim/walking-kxr-rl; export PATH=$HOME/.local/bin:$PATH
export KXREUS_ROOT=$HOME/kxr_wireless_sim/kxreus_assets KXR_OMNI_RANGE=0.3 WANDB_MODE=disabled MUJOCO_GL=egl CUDA_VISIBLE_DEVICES=0
D=$(ls -d logs/rsl_rl/kxrl2g_walk/*kxrl2g-omni-ft-wstd015 | tail -1); C=$(ls $D/model_*.pt | sort -V | tail -1); echo "ckpt $C"
uv run tools/omni_eval.py --robot kxrl2g --checkpoint $C --video out/kxrl2g_omni_ft.mp4 --label "kxrl2g omni +fine-tune $(basename $C .pt)" --width 640 --height 480 --fps 25 --json out/kxrl2g_omni_ft.json 2>&1 | tail -10
echo EVALDONE
