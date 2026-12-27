#!/bin/bash
# docs/kxr_terrain_aware/tools/collect.sh : 学習ホストから比較実験（地形の見える化）の結果を data/ と media/ に集める
#   base = ft_sweep.sh（今のまま追加学習）, tsB = critic に足元の高さ, tsAB = + 方策に 6 ステップの履歴
H=$(cd $(dirname $0)/..; pwd); D=$H/data; M=$H/media; mkdir -p $D/raw $M
R=${ROBOT:-kxrl2s-50x60}
get() { # host tag logname
  local h=$1 tag=$2 log=$3 E="ssh"; [ "$h" = ina24 ] && { E="ssh -J hatori"; h=inaba@10.50.244.119; }
  rsync -a -e "$E" "$h:kxr_wireless_sim/walking-kxr-rl/out/sweep/*_${R}_${tag}_*.json" $D/raw/ 2>/dev/null
  rsync -a -e "$E" "$h:kxr_wireless_sim/walking-kxr-rl/out/sweep/${R}_${tag}_*.mp4" $M/ 2>/dev/null
  rsync -a -e "$E" "$h:kxr_wireless_sim/alt/$log" $D/raw/ 2>/dev/null
}
# base は tag なしのファイル名（sc_<R>_<k>.json, tr_<R>_<k>_<T>.json, <R>_<T>.mp4）
rsync -a "hatori:kxr_wireless_sim/walking-kxr-rl/out/sweep/sc_${R}_[0-9]*.json" "hatori:kxr_wireless_sim/walking-kxr-rl/out/sweep/tr_${R}_[0-9]*.json" $D/raw/ 2>/dev/null
for T in rough slope_up stairs_up; do rsync -a hatori:kxr_wireless_sim/walking-kxr-rl/out/sweep/${R}_$T.mp4 $M/${R}_base_$T.mp4 2>/dev/null; done
rsync -a hatori:kxr_wireless_sim/alt/${R}_ftsweep.log $D/raw/ 2>/dev/null
get hatori tsB ${R}_tsB.log
get ina24 tsAB ${R}_tsAB.log
python3 $H/tools/summarize.py $D/raw $R > $D/summary.json && echo "wrote $D/summary.json"
