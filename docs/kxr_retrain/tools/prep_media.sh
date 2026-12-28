#!/bin/bash
# docs/kxr_retrain/tools/prep_media.sh : 評価の動画 (omni_eval, 640x480) を 480 幅にして media/ に置き、表紙の png を作る
H=$(cd $(dirname $0)/..; pwd)
for f in $H/data/spark/before/*_{slope_up,stairs_up}.mp4 $H/data/spark/after/*.mp4; do
  [ -f "$f" ] || continue; b=$(basename $f .mp4); k=$(basename $(dirname $f))
  o=$H/media/ev_${k}_$b.mp4; [ -f $o ] && [ $o -nt $f ] && continue
  ffmpeg -loglevel error -y -i $f -vf scale=480:-2 -c:v libx264 -crf 30 -preset veryfast -an -movflags +faststart $o
  ffmpeg -loglevel error -y -ss 4 -i $o -frames:v 1 $H/media/ev_${k}_$b.png
done
ls $H/media | wc -l
