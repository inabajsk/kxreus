#!/bin/bash
# docs/kxr_collision/tools/render_all.sh <per-body mjcf root> [kxrl2g link-version mjcf dir]
#   12 機種: 見た目 | リンクごと | 部品ごと の動画 (media/col_<R>.mp4/.png) と計算時間 (data/bench_<R>.json)
H=$(cd $(dirname $0)/..; pwd); K=$HOME/kxreus; MJ=$K/walking-kxr-rl/robot/mjcf; PB=$1; L2G=${2:-$MJ/kxrl2g}
PY=$K/walking-kxr-rl/.venv/bin/python; M2=$K/docs/kxrl2s_series/data/m2
row() { # name model-label qpos linkxml pbxml home
  echo "== $1"
  MUJOCO_GL=egl $PY $H/tools/render_collision.py --qpos $3 --xml $4 --xml2 $5 --home $6 --out $H/media/col_$1.mp4 --name "$2" --json $H/data/stat_$1.json 2>&1 | grep -v Warn | tail -1
  ffmpeg -loglevel error -y -ss 2.5 -i $H/media/col_$1.mp4 -frames:v 1 $H/media/col_$1.png
  $PY $H/tools/bench_collision.py --qpos $3 --xml $4 --xml2 $5 --home $6 --json $H/data/bench_$1.json 2>&1 | grep -v Warn | tail -1
}
row kxrl4d kxrl4d-c $K/rl/l4d-bp/model_3498_qpos.json $MJ/kxrl4d/kxrl4d.xml $PB/kxrl4d/kxrl4d.xml $MJ/kxrl4d/home.json
row kxrl4t kxrl4t-c $K/rl/l4t-bp2/model_1498_qpos.json $MJ/kxrl4t/kxrl4t.xml $PB/kxrl4t/kxrl4t.xml $MJ/kxrl4t/home.json
row kxrl6 kxrl6-c $K/rl/l6-bp/model_1499_qpos.json $MJ/kxrl6/kxrl6.xml $PB/kxrl6/kxrl6.xml $MJ/kxrl6/home.json
row kxrl2g kxrl2g-s3 $K/rl/l2g-bp3/model_15992_qpos.json $L2G/kxrl2g.xml $PB/kxrl2g/kxrl2g.xml $MJ/kxrl2g/home.json
row kxra6g kxra6g-s3 $K/rl/a6g-leg3/model_2999_qpos.json $MJ/kxra6g-leg/kxra6g-leg.xml $PB/kxra6g/kxra6g.xml $MJ/kxra6g-leg/home.json
for R in kxrl2s kxrl2s-70x100 kxrl2s-60x80 kxrl2s-50x80 kxrl2s-40x80 kxrl2s-50x60 kxrl2s-40x50; do
  row $R $R $M2/${R}_m2altbp_qpos.json $MJ/$R/$R.xml $PB/$R/$R.xml $MJ/$R/home.json
done
