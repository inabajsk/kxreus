#!/bin/bash
# kxrl2s sole variants: zero-shot eval of the kxrl2s omni policy (ft7 model_19994) on each variant,
# then fine-tune from it (omni, KXR_OMNI_STD=0.1, entropy 0.003, $ITERS it), eval + front/side videos.
# Both variants run in parallel on GPU1 (ina-24 ~/kxr_wireless_sim).  usage: ./run_soles.sh [ITERS] [variant ...]
# Variant home.json = kxrl2s's stance (joint_pos copied) and kxrl2s's foot sites (same x,y from the ankle),
# only base_height / site z re-fitted for the sole. History (2026-12-25): with each variant's own measured
# stance the kxrl2s policy fell 19-38 %; with sole-centre foot sites the inherited gait was punished by
# feet_lateral_gap (-5..-11 instead of -0.02) and the fine-tune stopped translating (vx 0.02 m/s).
# RUN=<suffix> names the run (default ft2); EXTRA_ENV="K=V ..." adds env for train.py.
ITERS=${1:-3000}; shift; VARS=${@:-"kxrl2s-60x80 kxrl2s-70x100"}
cd ~/kxr_wireless_sim/walking-kxr-rl
export PATH=$HOME/.local/bin:$PATH KXREUS_ROOT=$HOME/kxr_wireless_sim/kxreus_assets WANDB_MODE=disabled MUJOCO_GL=egl CUDA_VISIBLE_DEVICES=1 KXR_OMNI_RANGE=0.3
BASE=2026-12-25_09-31-36_kxrl2s-ft7; BCK=model_19994.pt
mkdir -p out/cmp out/sc out/soles
one() {
  R=$1; L=../soles_$R.log
  mkdir -p logs/rsl_rl/${R}_walk && rm -rf logs/rsl_rl/${R}_walk/$BASE && cp -r logs/rsl_rl/kxrl2s_walk/$BASE logs/rsl_rl/${R}_walk/
  B=logs/rsl_rl/${R}_walk/$BASE/$BCK
  if [ ! -s out/cmp/sc_${R}_zeroshot.json ]; then
    uv run tools/omni_eval_selfcol.py --robot $R --checkpoint $B --num-envs 16 --json out/cmp/sc_${R}_zeroshot.json > out/cmp/sc_${R}_zeroshot.log 2>&1
    uv run tools/omni_eval.py --robot $R --checkpoint $B --video out/soles/${R}_zeroshot.mp4 --label "$R  kxrl2s policy as-is (zero-shot)" --width 640 --height 480 --fps 25 --qpos-out out/soles/${R}_zeroshot_qpos.json > out/soles/${R}_zeroshot.log 2>&1
    echo "ZEROSHOT done" >> $L
  fi
  EX="${EXTRA_ENV:-}"
  env KXR_OMNI_STD=0.1 $EX uv run train.py $R walk --num-envs 4096 --iterations $ITERS --run-name $R-${RUN:-ft2} --agent.resume True --agent.load-run $BASE --agent.load-checkpoint $BCK --agent.algorithm.entropy-coef 0.003 >> $L 2>&1
  echo "train exit=$?" >> $L
  D=$(ls -d logs/rsl_rl/${R}_walk/*$R-${RUN:-ft2} | tail -1); C=$(ls $D/model_*.pt | sort -V | tail -1)
  uv run tools/omni_eval_selfcol.py --robot $R --checkpoint $C --num-envs 16 --json out/cmp/sc_${R}_${RUN:-ft2}.json > out/cmp/sc_${R}_${RUN:-ft2}.log 2>&1
  uv run tools/omni_eval.py --robot $R --checkpoint $C --video out/soles/${R}_ft.mp4 --label "$R omni walk (fine-tuned) $(basename $C .pt)" --width 640 --height 480 --fps 25 --qpos-out out/soles/${R}_ft_qpos.json > out/soles/${R}_ft.log 2>&1
  uv run tools/omni_eval_cam.py --robot $R --checkpoint $C --video out/soles/${R}_side.mp4 --label "$R side" --azimuth 90 --elevation -5 --cam-dist 0.8 --width 640 --height 480 --fps 25 > out/soles/${R}_side.log 2>&1
  echo "EVALDONE $D $C" >> $L
}
for R in $VARS; do one $R & sleep 20; done
wait
