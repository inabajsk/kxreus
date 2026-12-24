#!/bin/bash
# kxrl2g omni with full self-collision (default-on in robot_cfg) + self_collisions penalty, resume legcol model_6497
cd ~/kxr_wireless_sim/walking-kxr-rl
export PATH=$HOME/.local/bin:$PATH KXREUS_ROOT=$HOME/kxr_wireless_sim/kxreus_assets WANDB_MODE=disabled MUJOCO_GL=egl CUDA_VISIBLE_DEVICES=1
export KXR_OMNI_RANGE=0.3 KXR_OMNI_WSTD=0.15
uv run train.py kxrl2g walk --num-envs 4096 --iterations 3000 --run-name kxrl2g-omni-selfcol \
  --agent.resume True --agent.load-run 2026-12-24_20-08-46_kxrl2g-omni-legcol --agent.load-checkpoint model_6497.pt > ../sc2g.log 2>&1
echo "train exit=$?" >> ../sc2g.log
D=$(ls -d logs/rsl_rl/kxrl2g_walk/*kxrl2g-omni-selfcol | tail -1); C=$(ls $D/model_*.pt | sort -V | tail -1)
unset KXR_OMNI_WSTD
uv run tools/omni_eval_selfcol.py --robot kxrl2g --checkpoint $C --num-envs 16 --json out/cmp/sc_kxrl2g_selfcol_final.json > out/cmp/sc_kxrl2g_selfcol_final.log 2>&1
echo "EVALDONE $C" >> ../sc2g.log
