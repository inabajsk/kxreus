#!/bin/bash
# docs/kxr_retrain/tools/before_eval.sh <list> : 方策を新しい体のモデル (body の部品ごとの凸包) で評価する
#   学習をやり直す前の方策 (既定) と、学習した後の平地の方策 (OUT=after LABEL=after) の両方に使う
#   RANGE: 指令の速さの範囲 (評価は 0.8 倍で歩かせる)、SUF: 出力の名前に足す文字
#   <list> の 1 行: <robot> <checkpoint> <env-kind: l2s|omni|a6g|l2sT> <terrain: flat|slope_up|stairs_up|stairs_down|rough>
#   出力: ~/<base>/<OUT>/<robot>_<terrain><SUF>.json .mp4 _qpos.json
BASE=${BASE:-kxr_alt_sim}; cd ~/$BASE/walking-kxr-rl; O=~/$BASE/${OUT:-before}; mkdir -p $O; LB=${LABEL:-before}
export PATH=$HOME/.local/bin:$PATH KXREUS_ROOT=$HOME/$BASE/kxreus_assets WANDB_MODE=disabled MUJOCO_GL=egl CUDA_VISIBLE_DEVICES=0 LC_ALL=C.UTF-8
while read R CK K T; do
  [ -z "$R" ] && continue
  E="KXR_SELFCOL_DEPTH=0.001 KXR_OMNI_RANGE=${RANGE:-0.3} KXR_NJMAX=3000 KXR_EXTRA_ROBOTS=$R"
  case $K in
    l2s)  E="$E KXR_FOOT_SITE=centre KXR_FEET_GAP_W=0 KXR_STRIDE_W=2.0 KXR_STRIDE_SIGMA=0.03";;
    a6g)  E="$E KXR_FEET_GAP_W=0 KXR_STRIDE_W=2.0 KXR_STRIDE_MAX=0.03";;
    l2sT) E="$E KXR_FOOT_SITE=centre KXR_TERRAIN_HS=0.04 KXR_TERRAIN_STAIR=0.035 KXR_TERRAIN_TREAD=0.12 KXR_TERRAIN_SLOPE=0.33 KXR_TL_TRACK=1 KXR_POSE_SCALE=0.3 KXR_FEET_GAP_W=0";;
  esac
  TR=""; [ "$T" != flat ] && TR="--task-mode rough --terrain $T --difficulty 0.8"
  N=${R}_$T$SUF
  echo "== $N $(date +%H:%M:%S)"
  env $E uv run tools/omni_eval.py --robot $R --checkpoint $CK $TR --num-envs 16 --json $O/$N.json > $O/$N.log 2>&1
  env $E uv run tools/omni_eval.py --robot $R --checkpoint $CK $TR --video $O/$N.mp4 --label "$R $LB $T$SUF" --width 640 --height 480 --fps 25 --qpos-out $O/${N}_qpos.json >> $O/$N.log 2>&1
  [ "$T" = flat ] && env $E uv run tools/omni_eval_selfcol.py --robot $R --checkpoint $CK --num-envs 16 --json $O/${N}_selfcol.json >> $O/$N.log 2>&1
  [ -f $O/$N.json ] && echo "   ok" || { echo "   FAILED"; tail -3 $O/$N.log; }
done < $1
echo BEFOREDONE
