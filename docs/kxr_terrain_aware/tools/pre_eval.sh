#!/bin/bash
# 学習前（rough-bp1 = m2rough2 9997）を ts_sweep.sh と同じ地形・同じ評価で測り直す: out/sweep/{sc,tr}_<R>_pre_*.json
#   usage: pre_eval.sh <base> <robot>...   (checkpoint: logs/rsl_rl/<R>_rough/m2rough2-src/model_9997.pt)
BASE=$1; shift; cd ~/$BASE/walking-kxr-rl
export PATH=$HOME/.local/bin:$PATH KXREUS_ROOT=$HOME/$BASE/kxreus_assets WANDB_MODE=disabled MUJOCO_GL=egl CUDA_VISIBLE_DEVICES=0 KXR_OMNI_RANGE=0.3 KXR_FOOT_SITE=centre
export KXR_TERRAIN_HS=0.04 KXR_TERRAIN_STAIR=0.035 KXR_TERRAIN_TREAD=0.12 KXR_TERRAIN_SLOPE=0.33 KXR_TL_TRACK=1 KXR_PROGRESS_W=1.0 KXR_POSE_SCALE=0.3 KXR_FEET_GAP_W=0 KXR_STRIDE_W=2.0 KXR_STRIDE_SIGMA=0.03 KXR_TERRAIN_MIX=slope_up=0.25,stairs_up=0.25,stairs_down=0.2
mkdir -p out/sweep
for R in "$@"; do
  C=logs/rsl_rl/${R}_rough/m2rough2-src/model_9997.pt; [ -f $C ] || { echo "no $C"; continue; }
  uv run tools/omni_eval_selfcol.py --robot $R --checkpoint $C --num-envs 16 --json out/sweep/sc_${R}_pre.json > out/sweep/sc_${R}_pre.log 2>&1
  for T in rough slope_up stairs_up stairs_down; do
    uv run tools/omni_eval.py --robot $R --checkpoint $C --task-mode rough --terrain $T --difficulty 0.8 --num-envs 16 --json out/sweep/tr_${R}_pre_$T.json > out/sweep/tr_${R}_pre_$T.log 2>&1
  done
  for T in slope_up stairs_up; do
    uv run tools/omni_eval.py --robot $R --checkpoint $C --task-mode rough --terrain $T --difficulty 0.8 --video out/sweep/${R}_pre_$T.mp4 --label "$R before (rough-bp1) $T d=0.8" --width 640 --height 480 --fps 25 > out/sweep/${R}_pre_$T.evlog 2>&1
  done
  echo "PRE $R $(date)"
done
echo PREDONE
