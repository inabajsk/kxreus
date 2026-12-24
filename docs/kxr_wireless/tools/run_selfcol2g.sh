#!/bin/bash
# kxrl2g omni re-train with left/right leg collision avoidance (KXR_LEG_SELFCOL=1), resume omni-v3 (model_4498)
cd ~/kxr_wireless_sim/walking-kxr-rl
export PATH=$HOME/.local/bin:$PATH KXREUS_ROOT=$HOME/kxr_wireless_sim/kxreus_assets WANDB_MODE=disabled MUJOCO_GL=egl CUDA_VISIBLE_DEVICES=1
export KXR_OMNI_RANGE=0.3 KXR_OMNI_WSTD=0.15 KXR_LEG_SELFCOL=1
uv run train.py kxrl2g walk --num-envs 4096 --iterations 2000 --run-name kxrl2g-omni-legcol \
  --agent.resume True --agent.load-run 2026-12-24_16-22-05_kxrl2g-omni-ft-wstd015 --agent.load-checkpoint model_4498.pt > ../legcol2g.log 2>&1
echo "train exit=$?" >> ../legcol2g.log
D=$(ls -d logs/rsl_rl/kxrl2g_walk/*kxrl2g-omni-legcol | tail -1); C=$(ls $D/model_*.pt | sort -V | tail -1)
unset KXR_OMNI_WSTD
uv run tools/omni_eval_selfcol.py --robot kxrl2g --checkpoint $C --num-envs 16 --json out/cmp/kxrl2g_legcol_phys.json > out/cmp/kxrl2g_legcol_phys.log 2>&1
KXR_LEG_SELFCOL=0 uv run tools/omni_eval_selfcol.py --robot kxrl2g --checkpoint $C --num-envs 16 --json out/cmp/kxrl2g_legcol_nophys.json > out/cmp/kxrl2g_legcol_nophys.log 2>&1
echo "EVALDONE $C" >> ../legcol2g.log
