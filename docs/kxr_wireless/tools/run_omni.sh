#!/bin/bash
# Omnidirectional command videos (forward/back/left/right/diag/turn L/turn R/stop) for the deck
cd ~/kxr_wireless_sim/walking-kxr-rl; export PATH=$HOME/.local/bin:$PATH
export KXR_OMNI_RANGE=0.3 WANDB_MODE=disabled MUJOCO_GL=egl CUDA_VISIBLE_DEVICES=0
mkdir -p out
C=~/kxr_wireless_sim/ckpt
run () { echo "== $1"; uv run tools/omni_eval.py --robot $1 --checkpoint $2 --video out/$1_omni.mp4 --label "$3" --width 640 --height 480 --fps 25 --json out/$1_omni.json 2>&1 | tail -15; }
run kxrl4d $C/kxrl4d/2026-09-30_07-30-15_kxrl4d-omni-flat_model_2999.pt "kxrl4d omni-flat 3000 it"
run kxrl6  $C/kxrl6/2026-09-30_07-30-15_kxrl6-omni-flat_model_2999.pt "kxrl6 omni-flat 3000 it"
run kxrl2g $C/kxrl2g/2026-09-30_07-30-15_kxrl2g-omni-flat_model_2999.pt "kxrl2g omni-flat 3000 it"
run kxrl4t $C/kxrl4t/2026-09-19_08-10-09_kxrl4t-omni-payload-5k_model_900.pt "kxrl4t omni 900 it"
echo ALLDONE
