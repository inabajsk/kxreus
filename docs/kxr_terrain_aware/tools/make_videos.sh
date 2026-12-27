#!/bin/bash
# docs/kxr_terrain_aware/tools/make_videos.sh : 今のまま（左）と A+B（右）を横に並べた比較動画を media/ に作る
#   入力: media/<R>_base_<T>.mp4, media/<R>_tsAB_<T>.mp4（collect.sh が集める） 出力: media/cmp_<T>.mp4 + .png
H=$(cd $(dirname $0)/..; pwd); M=$H/media; R=${ROBOT:-kxrl2s-50x60}
FONT=/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc
for T in slope_up stairs_up; do
  A=$M/${R}_base_$T.mp4; B=$M/${R}_tsAB_$T.mp4
  [ -f $A ] && [ -f $B ] || { echo "skip $T (no $A or $B)"; continue; }
  ffmpeg -loglevel error -y -i $A -i $B -filter_complex \
"[0:v]scale=640:480,setsar=1,drawtext=fontfile=$FONT:text='今のまま追加学習':x=12:y=440:fontsize=26:fontcolor=white:box=1:boxcolor=0x5F6B7A@0.85:boxborderw=6[a];\
[1:v]scale=640:480,setsar=1,drawtext=fontfile=$FONT:text='A+B（履歴 + critic の高さ）':x=12:y=440:fontsize=26:fontcolor=white:box=1:boxcolor=0xE8772E@0.9:boxborderw=6[b];\
[a][b]hstack=inputs=2:shortest=1[v]" -map "[v]" -c:v libx264 -pix_fmt yuv420p -crf 26 -r 25 -movflags +faststart $M/cmp_$T.mp4
  ffmpeg -loglevel error -y -ss 6 -i $M/cmp_$T.mp4 -frames:v 1 $M/cmp_$T.png
  echo "wrote $M/cmp_$T.mp4"
done
