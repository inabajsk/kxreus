#!/bin/bash
# docs/kxr_terrain_aware/tools/collect_all.sh : 7 機種の A+B（tsAB）・学習前の評価し直し（pre）・今のまま（ftsweep）を data/raw と media/ に集め、
#   kxrl2s_series の media にも mj_<R>_tsab_<T>.mp4 / mj_<R>_pre_<T>.mp4 を置く
H=$(cd $(dirname $0)/..; pwd); D=$H/data/raw; M=$H/media; KS=$H/../kxrl2s_series/media; mkdir -p $D $M
src() { case $1 in ina24) echo "ssh -J hatori|inaba@10.50.244.119|kxr_wireless_sim";; spark1|spark2) echo "ssh|mi@$1|kxr_alt_sim";; *) echo "ssh|$1|kxr_wireless_sim";; esac; }
pull() { # host pattern dest
  IFS='|' read E T B <<< "$(src $1)"; rsync -a -e "$E" "$T:$B/walking-kxr-rl/out/sweep/$2" $3/ 2>/dev/null; }
pull_log() { IFS='|' read E T B <<< "$(src $1)"; rsync -a -e "$E" "$T:$B/alt/$2" $D/ 2>/dev/null; }
declare -A AB=([kxrl2s-50x60]=ina24 [kxrl2s-40x50]=ina24 [kxrl2s]=ina24 [kxrl2s-60x80]=ina24 [kxrl2s-50x80]=hatori [kxrl2s-40x80]=spark2 [kxrl2s-70x100]=spark1)
for R in "${!AB[@]}"; do
  h=${AB[$R]}
  pull $h "*_${R}_tsAB_*.json" $D; pull $h "${R}_tsAB_*.mp4" $M; pull_log $h ${R}_tsAB.log
  pull hatori "*_${R}_pre*.json" $D; pull hatori "${R}_pre_*.mp4" $M
  for T in slope_up stairs_up rough; do
    [ -f $M/${R}_tsAB_$T.mp4 ] && ffmpeg -loglevel error -y -i $M/${R}_tsAB_$T.mp4 -vf scale=480:-2 -c:v libx264 -crf 30 -preset veryfast -an -movflags +faststart $KS/mj_${R}_tsab_$T.mp4 && ffmpeg -loglevel error -y -ss 4 -i $KS/mj_${R}_tsab_$T.mp4 -frames:v 1 $KS/mj_${R}_tsab_$T.png
    [ -f $M/${R}_pre_$T.mp4 ] && cp $M/${R}_pre_$T.mp4 $KS/mj_${R}_pre_$T.mp4 && ffmpeg -loglevel error -y -ss 4 -i $KS/mj_${R}_pre_$T.mp4 -frames:v 1 $KS/mj_${R}_pre_$T.png
  done
done
pull ina24 "*_kxrl2s-40x50_[0-9]*.json" $D; pull_log ina24 kxrl2s-40x50_ftsweep.log
ls $D | wc -l
