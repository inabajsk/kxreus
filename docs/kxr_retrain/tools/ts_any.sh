#!/bin/bash
# docs/kxr_retrain/tools/ts_any.sh : 地形を見分ける学習 (A+B) を、どの機種でも 1 本で回す（2026-12-28）
#   usage: TAG=bbAB [NENV=2048] [TERR=l2s] [NOWIDEN=1] [KNOBS="KXR_ENERGY_W=..."] ts_any.sh <robot> <base> <src-ckpt> [IT]
#   A = actor が直近 6 歩の IMU・重力方向・関節角を見る ($KXR_ACTOR_HIST=6)
#   B = critic だけが足もとの高さを測る ($KXR_CRITIC_HEIGHT=1)
#   <src-ckpt> (A+B なしの方策) を、新しい入力の重みを 0 にして広げてから rough で学習する。
#   入力の次元はチェックポイントから計算する: actor + (6 + 関節数) * 6、critic + 77（高さの点）
#   最後に 4 つの地形 (d=0.8) で評価し、上り坂・上り階段は動画と qpos も残す: ~/<base>/after/<robot>_T_<terrain>.*
[ -f ~/kxr_alt_sim/skip_$1 ] && { echo skipped $1; exit 0; }
R=$1; BASE=$2; SRC=$3; IT=${4:-3000}; ST=${TAG:-bbAB}
cd ~/$BASE/walking-kxr-rl
export PATH=$HOME/.local/bin:$PATH KXREUS_ROOT=$HOME/$BASE/kxreus_assets WANDB_MODE=disabled MUJOCO_GL=egl CUDA_VISIBLE_DEVICES=0 LC_ALL=C.UTF-8
export KXR_OMNI_RANGE=0.3 KXR_NJMAX=3000 KXR_SELFCOL_DEPTH=0.001 KXR_EXTRA_ROBOTS=$R KXR_PROGRESS_W=1.0 KXR_ACTOR_HIST=6 KXR_CRITIC_HEIGHT=1
if [ "$TERR" = l2s ]; then
  export KXR_FOOT_SITE=centre KXR_TERRAIN_HS=0.04 KXR_TERRAIN_STAIR=0.035 KXR_TERRAIN_TREAD=0.12 KXR_TERRAIN_SLOPE=0.33 KXR_TL_TRACK=1 KXR_POSE_SCALE=0.3 KXR_FEET_GAP_W=0 KXR_STRIDE_W=2.0 KXR_STRIDE_SIGMA=0.03 KXR_TERRAIN_MIX=slope_up=0.25,stairs_up=0.25,stairs_down=0.2
fi
# 機種ごとの決まり（2026-12-28 夜）。TERR= や KNOBS で渡した値のほうが優先
#   KXR_TERRAIN_BOX=1: 新しい体の凸包は height field の上で跳ねて転ぶので、坂・でこぼこを箱で作る（terrain.py）
#   kxra6g-leg: 平地と同じく足の間隔の罰を切り、歩幅の報酬を入れる（切り忘れで -3.75 の罰が他を上回っていた）
case $R in kxrl4*|kxrl6*|kxra6g*) export KXR_TERRAIN_BOX=${KXR_TERRAIN_BOX-1};; esac
case $R in
  kxra6g*) export KXR_FEET_GAP_W=${KXR_FEET_GAP_W-0} KXR_STRIDE_W=${KXR_STRIDE_W-2.0} KXR_STRIDE_MAX=${KXR_STRIDE_MAX-0.03};;
  kxrl4t)  export KXR_OMNI_STD=${KXR_OMNI_STD-0.08};;
esac
for kv in $KNOBS; do export $kv; done
mkdir -p ../alt ~/$BASE/after; A=~/$BASE/after
L=../alt/${R}_$ST.log; echo "START $(date) R=$R TAG=$ST IT=$IT SRC=$SRC TERR=$TERR KNOBS=$KNOBS BOX=$KXR_TERRAIN_BOX" > $L
CK=$(basename $SRC); E=${R}_rough; W=widened-$ST; mkdir -p logs/rsl_rl/$E/$W
read AD CD < <(.venv/bin/python -c "
import torch,sys
d=torch.load('$SRC',map_location='cpu',weights_only=False)
a=d['actor_state_dict']; c=d['critic_state_dict']
w=[k for k in a if k.startswith('mlp.') and k.endswith('.weight')]
ad=a['mlp.0.weight'].shape[1]; nj=a[sorted(w,key=lambda k:int(k.split('.')[1]))[-1]].shape[0]; cd=c['mlp.0.weight'].shape[1]
print(ad+(6+nj)*6, cd+77)")
echo "dims $AD/$CD" >> $L
if [ "$NOWIDEN" = 1 ]; then  # already a terrain-aware (A+B) checkpoint of a robot with the same joints: use as is
  cp $SRC logs/rsl_rl/$E/$W/$CK; echo "no widening (NOWIDEN=1)" >> $L
else
  uv run tools/widen_ckpt.py $SRC logs/rsl_rl/$E/$W/$CK --actor-dim $AD --critic-dim $CD >> $L 2>&1
fi
uv run train.py $R rough --num-envs ${NENV:-4096} --iterations $IT --run-name $R-$ST --agent.resume True --agent.load-run $W --agent.load-checkpoint $CK 2>&1 | grep -av -e "height field collision overflow" -e "decrease the number of hfield rows" -e "contact match overflow" >> $L  # MuJoCo の hfield 接触あふれの警告は捨てる (ina-24 で 335 GB になった)
echo "train exit=${PIPESTATUS[0]} $(date)" >> $L
D=$(ls -d logs/rsl_rl/$E/*$R-$ST | tail -1); C=$(ls $D/model_*.pt | sort -t_ -k2 -n | tail -1); echo "FINAL $C" >> $L
uv run tools/omni_eval_selfcol.py --robot $R --checkpoint $C --num-envs 16 --json $A/${R}_T_selfcol.json > $A/${R}_T_selfcol.log 2>&1
for T in slope_up stairs_up stairs_down rough; do
  uv run tools/omni_eval.py --robot $R --checkpoint $C --task-mode rough --terrain $T --difficulty 0.8 --num-envs 16 --json $A/${R}_T_$T.json > $A/${R}_T_$T.log 2>&1
done
for T in slope_up stairs_up; do
  uv run tools/omni_eval.py --robot $R --checkpoint $C --task-mode rough --terrain $T --difficulty 0.8 --video $A/${R}_T_$T.mp4 --label "$R after $T" --width 640 --height 480 --fps 25 --qpos-out $A/${R}_T_${T}_qpos.json >> $A/${R}_T_$T.log 2>&1
done
echo "SWEEPDONE $D $(date)" >> $L
