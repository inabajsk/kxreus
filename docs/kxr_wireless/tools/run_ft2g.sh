#!/bin/bash
# kxrl2g omni fine-tune for turning: resume model_2999, yaw tracking std 0.707 -> 0.15 (KXR_OMNI_WSTD)
cd ~/kxr_wireless_sim/walking-kxr-rl
export PATH=$HOME/.local/bin:$PATH KXREUS_ROOT=$HOME/kxr_wireless_sim/kxreus_assets KXR_OMNI_RANGE=0.3 KXR_OMNI_WSTD=0.15 WANDB_MODE=disabled MUJOCO_GL=egl CUDA_VISIBLE_DEVICES=0
uv run train.py kxrl2g walk --num-envs 4096 --iterations 1500 --run-name kxrl2g-omni-ft-wstd015 \
  --agent.resume True --agent.load-run 2026-09-30_07-30-15_kxrl2g-omni-flat --agent.load-checkpoint model_2999.pt
echo "exit=$?"
