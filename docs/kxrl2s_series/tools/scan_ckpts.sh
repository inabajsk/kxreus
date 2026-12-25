#!/bin/bash
# scan_ckpts.sh: 追加学習の途中チェックポイントを omni_eval_selfcol で評価する (後半で前後・横の速さが落ちたため)
cd ~/kxr_wireless_sim/walking-kxr-rl
export PATH=$HOME/.local/bin:$PATH KXREUS_ROOT=$HOME/kxr_wireless_sim/kxreus_assets WANDB_MODE=disabled MUJOCO_GL=egl CUDA_VISIBLE_DEVICES=1 KXR_OMNI_RANGE=0.3
mkdir -p out/scan
for R in kxrl2s-60x80 kxrl2s-70x100; do
  D=$(ls -d logs/rsl_rl/${R}_walk/*$R-ft | tail -1)
  for it in 20200 20500 21000 21500 22000; do
    uv run tools/omni_eval_selfcol.py --robot $R --checkpoint $D/model_$it.pt --num-envs 16 --json out/scan/${R}_$it.json > out/scan/${R}_$it.log 2>&1 &
  done
  wait
done
