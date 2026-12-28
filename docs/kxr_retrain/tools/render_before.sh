#!/bin/bash
# docs/kxr_retrain/tools/render_before.sh <dir> <tag> : 評価で記録した平地の歩行 (<dir>/<R>_flat<suf>_qpos.json) を、
#   学習で使う MJCF (walking-kxr-rl/robot/mjcf) で再生し、見た目 | 当たり判定と接触点 の動画 media/<tag>_<R>.mp4 にする
H=$(cd $(dirname $0)/..; pwd); K=$HOME/kxreus; MJ=$K/walking-kxr-rl/robot/mjcf; PY=$K/walking-kxr-rl/.venv/bin/python
SRC=$1; TAG=$2; SUF=${3:-}
for R in kxrl4d kxrl4t kxrl6 kxrl2g kxra6g-leg kxrl2s kxrl2s-70x100 kxrl2s-60x80 kxrl2s-50x80 kxrl2s-40x80 kxrl2s-50x60 kxrl2s-40x50; do
  Q=$SRC/${R}_flat${SUF}_qpos.json; [ -f $Q ] || continue
  MUJOCO_GL=egl $PY $K/docs/kxr_mujoco_collision/tools/render_walk.py --xml $MJ/$R/$R.xml --home $MJ/$R/home.json --qpos $Q \
    --out $H/media/${TAG}_$R.mp4 --json $H/data/${TAG}_$R.json --name "$R $TAG" 2>&1 | grep -v Warn | tail -1 | cut -c1-120
  ffmpeg -loglevel error -y -ss 3 -i $H/media/${TAG}_$R.mp4 -frames:v 1 $H/media/${TAG}_$R.png
done
