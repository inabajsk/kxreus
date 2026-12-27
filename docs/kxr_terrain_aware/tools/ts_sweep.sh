#!/bin/bash
# terrain-awareness experiment (2026-12-27): same start and schedule as ft_sweep.sh (the baseline),
# but with $KXR_ACTOR_HIST / $KXR_CRITIC_HEIGHT on; the checkpoint is widened with zero weights first.
#   usage: TAG=tsAB HIST=6 CH=1 ts_sweep.sh <robot> <base> <load-run-dir> <ckpt> <actor-dim> <critic-dim> [IT] [STEP]
R=$1; BASE=$2; LR=$3; CK=$4; AD=$5; CD=$6; IT=${7:-3000}; STEP=${8:-500}; ST=${TAG:-ts}
cd ~/$BASE/walking-kxr-rl
export PATH=$HOME/.local/bin:$PATH KXREUS_ROOT=$HOME/$BASE/kxreus_assets WANDB_MODE=disabled MUJOCO_GL=egl CUDA_VISIBLE_DEVICES=0 KXR_OMNI_RANGE=0.3 KXR_FOOT_SITE=centre
export KXR_TERRAIN_HS=0.04 KXR_TERRAIN_STAIR=0.035 KXR_TERRAIN_TREAD=0.12 KXR_TERRAIN_SLOPE=0.33 KXR_TL_TRACK=1 KXR_PROGRESS_W=1.0 KXR_POSE_SCALE=0.3 KXR_FEET_GAP_W=0 KXR_STRIDE_W=2.0 KXR_STRIDE_SIGMA=0.03 KXR_TERRAIN_MIX=slope_up=0.25,stairs_up=0.25,stairs_down=0.2
[ "${HIST:-0}" -ge 2 ] && export KXR_ACTOR_HIST=$HIST
[ "${CH:-0}" = 1 ] && export KXR_CRITIC_HEIGHT=1
mkdir -p ../alt out/sweep
L=../alt/${R}_$ST.log; echo "START $(date) R=$R TAG=$ST HIST=${HIST:-0} CH=${CH:-0} IT=$IT LR=$LR CK=$CK dims $AD/$CD" > $L
E=${R}_rough; W=widened-$ST; mkdir -p logs/rsl_rl/$E/$W
uv run tools/widen_ckpt.py $LR/$CK logs/rsl_rl/$E/$W/$CK --actor-dim $AD --critic-dim $CD >> $L 2>&1
uv run train.py $R rough --num-envs 4096 --iterations $IT --run-name $R-$ST --agent.resume True --agent.load-run $W --agent.load-checkpoint $CK >> $L 2>&1
echo "train exit=$? $(date)" >> $L
D=$(ls -d logs/rsl_rl/$E/*$R-$ST | tail -1)
C0=$(echo $CK | sed 's/model_\([0-9]*\).pt/\1/')
for k in $(seq $STEP $STEP $IT); do
  want=$((C0 + k)); C=$(ls $D/model_*.pt | sed 's/.*model_\([0-9]*\).pt/\1/' | sort -n | awk -v w=$want 'BEGIN{b=-1;bd=1e9}{d=$1-w; if(d<0)d=-d; if(d<bd){bd=d;b=$1}}END{print b}')
  C=$D/model_$C.pt; echo "EVAL k=$k $C $(date)" >> $L
  uv run tools/omni_eval_selfcol.py --robot $R --checkpoint $C --num-envs 16 --json out/sweep/sc_${R}_${ST}_$k.json > out/sweep/sc_${R}_${ST}_$k.log 2>&1
  for T in rough slope_up stairs_up stairs_down; do
    uv run tools/omni_eval.py --robot $R --checkpoint $C --task-mode rough --terrain $T --difficulty 0.8 --num-envs 16 --json out/sweep/tr_${R}_${ST}_${k}_$T.json > out/sweep/tr_${R}_${ST}_${k}_$T.log 2>&1
  done
done
for T in slope_up stairs_up rough; do
  uv run tools/omni_eval.py --robot $R --checkpoint $C --task-mode rough --terrain $T --difficulty 0.8 --video out/sweep/${R}_${ST}_${T}.mp4 --label "$R $ST +$IT it $T d=0.8" --width 640 --height 480 --fps 25 > out/sweep/${R}_${ST}_$T.evlog 2>&1
done
echo "SWEEPDONE $D $(date)" >> $L
