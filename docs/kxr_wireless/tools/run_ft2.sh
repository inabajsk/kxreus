#!/bin/bash
# kxrl4t omni fine-tune round 2. $1 = A|B
# A: lin std 0.08, yaw std 0.25, entropy 0.002, cmd range 0.19 (v_max cap)
# B: same but cmd range 0.12, lin std 0.06 (closer to what kxrl4t can physically do)
V=$1; cd ~/kxr_wireless_sim/walking-kxr-rl
export PATH=$HOME/.local/bin:$PATH KXREUS_ROOT=$HOME/kxr_wireless_sim/kxreus_assets WANDB_MODE=disabled MUJOCO_GL=egl CUDA_VISIBLE_DEVICES=0 KXR_OMNI_WSTD=0.25
if [ $V = A ]; then export KXR_OMNI_RANGE=0.3 KXR_OMNI_STD=0.08; else export KXR_OMNI_RANGE=0.12 KXR_OMNI_STD=0.06; fi
uv run train.py kxrl4t walk --num-envs 4096 --iterations 3000 --run-name kxrl4t-omni-ft2$V \
  --agent.resume True --agent.load-run 2026-12-24_15-56-50_kxrl4t-omni-ft-std008 --agent.load-checkpoint model_2899.pt \
  --agent.algorithm.entropy-coef 0.002 > ../ft2$V.log 2>&1
echo "train exit=$?" >> ../ft2$V.log
D=$(ls -d logs/rsl_rl/kxrl4t_walk/*kxrl4t-omni-ft2$V | tail -1); C=$(ls $D/model_*.pt | sort -V | tail -1)
export KXR_OMNI_RANGE=0.3; unset KXR_OMNI_STD KXR_OMNI_WSTD
uv run tools/omni_eval.py --robot kxrl4t --checkpoint $C --num-envs 16 --json out/cmp/kxrl4t_ft2$V.json > out/cmp/kxrl4t_ft2$V.log 2>&1
echo "EVALDONE $C" >> ../ft2$V.log
