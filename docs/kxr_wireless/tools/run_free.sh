#!/bin/bash
# collision-FREE fine-tune: self-collision on (robot_cfg) + self_collisions penalty (F 0.05 N, W 2.0). $1 = kxrl4d | kxrl2g
R=$1; cd ~/kxr_wireless_sim/walking-kxr-rl
export PATH=$HOME/.local/bin:$PATH KXREUS_ROOT=$HOME/kxr_wireless_sim/kxreus_assets WANDB_MODE=disabled MUJOCO_GL=egl CUDA_VISIBLE_DEVICES=1 KXR_OMNI_RANGE=0.3
if [ $R = kxrl4d ]; then RUN=dist-omni-v2; CK=model_0.pt; else
  export KXR_OMNI_WSTD=0.15; D=$(ls -d logs/rsl_rl/kxrl2g_walk/*kxrl2g-omni-selfcol | tail -1); RUN=$(basename $D); CK=$(basename $(ls $D/model_*.pt | sort -V | tail -1)); fi
uv run train.py $R walk --num-envs 4096 --iterations 2000 --run-name $R-omni-free \
  --agent.resume True --agent.load-run $RUN --agent.load-checkpoint $CK > ../free_$R.log 2>&1
echo "train exit=$?" >> ../free_$R.log
D=$(ls -d logs/rsl_rl/${R}_walk/*$R-omni-free | tail -1); C=$(ls $D/model_*.pt | sort -V | tail -1)
unset KXR_OMNI_WSTD
uv run tools/omni_eval_selfcol.py --robot $R --checkpoint $C --num-envs 16 --json out/cmp/sc_${R}_free.json > out/cmp/sc_${R}_free.log 2>&1
uv run tools/omni_eval.py --robot $R --checkpoint $C --video out/sc/${R}_omni_free.mp4 --label "$R collision-free fine-tune $(basename $C .pt)" --width 640 --height 480 --fps 25 > out/sc/${R}_omni_free.log 2>&1
echo "EVALDONE $C" >> ../free_$R.log
