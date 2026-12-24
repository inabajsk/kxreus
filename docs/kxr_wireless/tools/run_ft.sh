#!/bin/bash
# kxrl4t omni fine-tune: resume model_900, tracking std 0.19 -> 0.08 (KXR_OMNI_STD)
cd ~/kxr_wireless_sim/walking-kxr-rl
export PATH=$HOME/.local/bin:$PATH KXREUS_ROOT=$HOME/kxr_wireless_sim/kxreus_assets KXR_OMNI_RANGE=0.3 KXR_OMNI_STD=0.08 WANDB_MODE=disabled MUJOCO_GL=egl CUDA_VISIBLE_DEVICES=0
uv run train.py kxrl4t walk --num-envs 4096 --iterations 2000 --run-name kxrl4t-omni-ft-std008 \
  --agent.resume True --agent.load-run 2026-09-19_08-10-09_kxrl4t-omni-payload-5k --agent.load-checkpoint model_900.pt
echo "exit=$?"
