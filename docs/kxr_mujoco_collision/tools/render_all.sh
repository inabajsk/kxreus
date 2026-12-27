#!/bin/bash
# docs/kxr_mujoco_collision/tools/render_all.sh <gen-dir>
#   <gen-dir> は kxr-train-model の :kxreus-dir（urdfs/<R>/）と :wkr-dir = <gen-dir>/wkr（robot/mjcf/<R>/）。
#   12 機種: 静止画 media/st_<R>.png（見た目 | MJCF 当たり判定 | 重ね | URDF→MuJoCo 当たり判定）と
#            歩行の動画 media/walk_<R>.mp4/.png（MJCF の見た目 | 当たり判定と接触点）、
#                       media/uwalk_<R>.mp4/.png（URDF の visual | collision と接触点）。どちらも全方向の 24 秒
H=$(cd $(dirname $0)/..; pwd); K=$HOME/kxreus; G=$1; MJ=$K/walking-kxr-rl/robot/mjcf
PY=$K/walking-kxr-rl/.venv/bin/python; M2=$K/docs/kxrl2s_series/data/m2
row() { # train-name label qpos home
  echo "== $1"
  MUJOCO_GL=egl $PY $H/tools/render_static.py --xml $G/wkr/robot/mjcf/$1/$1.xml --urdf $G/urdfs/$1/urdf/$1.urdf \
    --meshdir $G/urdfs/$1/meshes --out $H/media/st_$1.png --json $H/data/st_$1.json --name "$2" 2>&1 | grep -v Warn | tail -1 | cut -c1-160
  MUJOCO_GL=egl $PY $H/tools/render_walk.py --xml $G/wkr/robot/mjcf/$1/$1.xml --home $4 --qpos $3 \
    --out $H/media/walk_$1.mp4 --json $H/data/walk_$1.json --name "$2" 2>&1 | grep -v Warn | tail -1
  ffmpeg -loglevel error -y -ss 3 -i $H/media/walk_$1.mp4 -frames:v 1 $H/media/walk_$1.png
  MUJOCO_GL=egl $PY $H/tools/render_walk.py --urdf $G/urdfs/$1/urdf/$1.urdf --meshdir $G/urdfs/$1/meshes --home $4 --qpos $3 \
    --out $H/media/uwalk_$1.mp4 --json $H/data/uwalk_$1.json --name "$2 URDF" 2>&1 | grep -v Warn | tail -1
  ffmpeg -loglevel error -y -ss 3 -i $H/media/uwalk_$1.mp4 -frames:v 1 $H/media/uwalk_$1.png
}
row kxrl4d kxrl4d-c $K/rl/l4d-bp/model_3498_qpos.json $MJ/kxrl4d/home.json
row kxrl4t kxrl4t-c $K/rl/l4t-bp2/model_1498_qpos.json $MJ/kxrl4t/home.json
row kxrl6 kxrl6-c $K/rl/l6-bp/model_1499_qpos.json $MJ/kxrl6/home.json
row kxrl2g kxrl2g-s3 $K/rl/l2g-bp3/model_15992_qpos.json $MJ/kxrl2g/home.json
row kxra6g kxra6g-s3 $K/rl/a6g-leg3/model_2999_qpos.json $MJ/kxra6g-leg/home.json
for R in kxrl2s kxrl2s-70x100 kxrl2s-60x80 kxrl2s-50x80 kxrl2s-40x80 kxrl2s-50x60 kxrl2s-40x50; do
  row $R $R $M2/${R}_m2altbp_qpos.json $MJ/$R/home.json
done
