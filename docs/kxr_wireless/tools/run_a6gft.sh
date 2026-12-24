#!/bin/bash
# kxra6g omni walk from scratch: self-collision ON + self_collisions penalty (repo defaults), 4000 it
R=kxra6g; cd ~/kxr_wireless_sim/walking-kxr-rl
export PATH=$HOME/.local/bin:$PATH KXREUS_ROOT=$HOME/kxr_wireless_sim/kxreus_assets WANDB_MODE=disabled MUJOCO_GL=egl CUDA_VISIBLE_DEVICES=1 KXR_OMNI_RANGE=0.3 KXR_OMNI_STD=0.12
uv run train.py $R walk --num-envs 4096 --iterations 2000 --run-name $R-omni-ft --agent.resume True --agent.load-run 2026-12-24_23-30-44_kxra6g-omni --agent.load-checkpoint model_3999.pt > ../a6gft.log 2>&1
echo "train exit=$?" >> ../a6gft.log
D=$(ls -d logs/rsl_rl/${R}_walk/*$R-omni-ft | tail -1); C=$(ls $D/model_*.pt | sort -V | tail -1)
mkdir -p out/cmp out/sc
KXR_OMNI_STD= uv run tools/omni_eval_selfcol.py --robot $R --checkpoint $C --num-envs 16 --json out/cmp/sc_${R}_omni_ft.json > out/cmp/sc_${R}_omni_ft.log 2>&1
uv run tools/omni_eval.py --robot $R --checkpoint $C --video out/sc/${R}_omni_ft.mp4 --label "$R omni walk (self-collision ON) $(basename $C .pt)" --width 640 --height 480 --fps 25 > out/sc/${R}_omni_ft.log 2>&1
echo "EVALDONE $C" >> ../a6gft.log
