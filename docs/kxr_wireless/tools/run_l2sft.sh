#!/bin/bash
# kxrl2s fine-tune stage: $1=stage-name $2=load-run $3=checkpoint $4=iterations ; extra env via EXTRA="K=V ..."
R=kxrl2s; ST=$1; cd ~/kxr_wireless_sim/walking-kxr-rl
export PATH=$HOME/.local/bin:$PATH KXREUS_ROOT=$HOME/kxr_wireless_sim/kxreus_assets WANDB_MODE=disabled MUJOCO_GL=egl CUDA_VISIBLE_DEVICES=1 KXR_OMNI_RANGE=0.3
L=../l2s_$ST.log
env $EXTRA uv run train.py $R walk --num-envs 4096 --iterations $4 --run-name $R-$ST --agent.resume True --agent.load-run $2 --agent.load-checkpoint $3 $AGENT > $L 2>&1
echo "train exit=$?" >> $L
D=$(ls -d logs/rsl_rl/${R}_walk/*$R-$ST | tail -1); C=$(ls $D/model_*.pt | sort -V | tail -1)
uv run tools/omni_eval_selfcol.py --robot $R --checkpoint $C --num-envs 16 --json out/cmp/sc_${R}_$ST.json > out/cmp/sc_${R}_$ST.log 2>&1
uv run tools/omni_eval.py --robot $R --checkpoint $C --video out/sc/${R}_$ST.mp4 --label "$R omni walk (self-collision ON) $ST $(basename $C .pt)" --width 640 --height 480 --fps 25 > out/sc/${R}_$ST.log 2>&1
echo "EVALDONE $(basename $D) $(basename $C)" >> $L
