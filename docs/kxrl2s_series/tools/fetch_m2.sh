#!/bin/bash
# モジュールつき 7 機種のゼロからの学習結果（pipe.sh）を集め、スライド用の動画・画像・データを作る
#   [TS=m2rough2] tools/fetch_m2.sh [robot ...]   （TS: 地形の段の名前。既定 m2rough）
#   背中の M5（AtomS3＋ベース）つきモデルでの評価: TS=m2r2bp（平地は m2altbp があればそれを使う）
H=$(cd $(dirname $0)/..; pwd); D=$H/data/m2; M=$H/media; mkdir -p $D/logs $M
host(){ case $1 in kxrl2s-50x80|kxrl2s-50x60) echo "hatori kxr_wireless_sim";; kxrl2s|kxrl2s-60x80|kxrl2s-70x100) echo "ina kxr_wireless_sim";;
  kxrl2s-40x80) echo "mi@spark1 kxr_alt_sim";; kxrl2s-40x50) echo "mi@spark2 kxr_alt_sim";; esac; }
RS(){ local h=$1; shift; if [ $h = ina ]; then rsync -a -e "ssh -o BatchMode=yes -J hatori" "${@/#ina:/inaba@10.50.244.119:}"; else rsync -a -e "ssh -o BatchMode=yes" "$@"; fi; }
TS=${TS:-m2rough}
ROB=${@:-kxrl2s kxrl2s-70x100 kxrl2s-60x80 kxrl2s-50x80 kxrl2s-40x80 kxrl2s-50x60 kxrl2s-40x50}
for R in $ROB; do
  read h b <<< "$(host $R)"; O=$b/walking-kxr-rl/out/alt
  RS $h "$h:$b/alt/${R}_pipe*.log" "$h:$b/alt/${R}_m2*.lead" "$h:$b/alt/${R}_m2*.log" $D/logs/ 2>/dev/null
  RS $h "$h:$O/sc_${R}_m2*.json" "$h:$O/tr_${R}_${TS}_*.json" "$h:$O/${R}_m2*_qpos.json" "$h:$O/${R}_m2*.mp4" $D/ 2>/dev/null
  FS=m2alt; [ -f $D/${R}_m2alt2.mp4 ] && FS=m2alt2; [ -f $D/${R}_m2altbp.mp4 ] && FS=m2altbp
  [ -f $D/${R}_$FS.mp4 ] && cp $D/${R}_$FS.mp4 $M/mj_${R}_m2.mp4 && ffmpeg -loglevel error -y -ss 3 -i $M/mj_${R}_m2.mp4 -frames:v 1 $M/mj_${R}_m2.png
  for t in rough slope_up stairs_up stairs_down; do
    f=$D/${R}_${TS}_$t.mp4; [ -f $f ] && cp $f $M/mj_${R}_m2t_$t.mp4 && ffmpeg -loglevel error -y -ss 3 -i $f -frames:v 1 $M/mj_${R}_m2t_$t.png
  done
  [ -f $D/${R}_$TS.mp4 ] && cp $D/${R}_$TS.mp4 $M/mj_${R}_m2t_flat.mp4 && ffmpeg -loglevel error -y -ss 3 -i $M/mj_${R}_m2t_flat.mp4 -frames:v 1 $M/mj_${R}_m2t_flat.png
  q=$D/${R}_${FS}_qpos.json; [ -f $q ] && [ ! -f $M/irt_${R}_m2.mp4 -o $q -nt $M/irt_${R}_m2.mp4 ] && $H/tools/run_walk_irt.sh $R $q $M/irt_${R}_m2.mp4 && \
    ffmpeg -loglevel error -y -ss 3 -i $M/irt_${R}_m2.mp4 -frames:v 1 $M/irt_${R}_m2.png
  echo "$R flat=$FS $(ls $D/tr_${R}_${TS}_*.json 2>/dev/null | wc -l) terrain json"
done
