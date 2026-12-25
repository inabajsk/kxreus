#!/bin/bash
# ina-24 の学習結果 (評価 JSON・MuJoCo 動画・関節軌道・学習ログ) を取ってきて、irtviewer 動画と学習曲線を作る
set -e
H=$(cd $(dirname $0)/..; pwd); R=inaba@10.50.244.119; SSH="ssh -o BatchMode=yes -J hatori"
W=kxr_wireless_sim/walking-kxr-rl
mkdir -p $H/data $H/media $H/data/raw
rsync -a -e "$SSH" "$R:$W/out/cmp/sc_kxrl2s-*.json" "$R:$W/out/cmp/sc_kxrl2s_ft7.json" $H/data/
rsync -a -e "$SSH" "$R:$W/out/soles/" $H/data/raw/
mkdir -p $H/data/raw/logs
rsync -a -e "$SSH" "$R:kxr_wireless_sim/soles_kxrl2s-*.log" $H/data/raw/logs/
rsync -a -e "$SSH" "$R:kxr_wireless_sim/old_soles_try1/soles_kxrl2s-70x100_try1.log" $H/data/raw/logs/try1_70x100.log
rsync -a -e "$SSH" "$R:kxr_wireless_sim/old_soles_try1/sc_kxrl2s-*_zeroshot.json" $H/data/raw/
for v in kxrl2s-60x80 kxrl2s-70x100; do cp $H/data/raw/sc_${v}_zeroshot.json $H/data/sc_${v}_zeroshot_oldhome.json; done
for v in kxrl2s-60x80 kxrl2s-70x100; do
  for k in ft side zeroshot; do
    f=$H/data/raw/${v}_$k.mp4; [ -f $f ] || continue
    cp $f $H/media/mj_${v}_$k.mp4; ffmpeg -y -loglevel error -ss 3 -i $f -frames:v 1 $H/media/mj_${v}_$k.png
  done
  q=$H/data/raw/${v}_ft_qpos.json
  [ -f $q ] && $H/tools/run_walk_irt.sh $v $q $H/media/irt_$v.mp4
done
python3 $H/tools/parse_curves.py $H/data/curves.json \
  "kxrl2s-60x80=$H/data/raw/logs/soles_kxrl2s-60x80.log" "kxrl2s-70x100=$H/data/raw/logs/soles_kxrl2s-70x100.log" \
  "60x80 足裏中心を基準にした回（崩れた）=$H/data/raw/logs/soles_kxrl2s-60x80_ft1.log"
