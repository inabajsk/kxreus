#!/bin/bash
# STEPサンプルの表示動画を作る: slides/step_io/media/*.mp4
#   $ cd ~/kxreus/slides/step_io/tools && ./record-all.sh
set -e
TOOLS=$(cd $(dirname $0) && pwd)
MEDIA=$TOOLS/../media
FR=${FR:-/tmp/step_io_frames}
STPS=$HOME/kxreus/stps
mkdir -p $MEDIA
rec () { # name stp extra-lisp-args
  rm -rf $FR/$1; mkdir -p $FR/$1
  (cd $TOOLS && xvfb-run -a -s "-screen 0 1280x1024x24" irteusgl record-step-video.l \
     "$4" "(record-step-robot \"$2\" \"$FR/$1\" $3)" "(exit)" < /dev/null > $FR/$1.log 2>&1)
  ffmpeg -y -loglevel error -framerate 30 -i $FR/$1/f%04d.ppm -c:v libx264 -pix_fmt yuv420p -crf 20 $MEDIA/$1.mp4
  ffmpeg -y -loglevel error -i $FR/$1/f0040.ppm $MEDIA/$1.png
  echo "recorded $MEDIA/$1.mp4"
}
KXR='(progn (require :rcb4robots) (setq *orig* (make-kxr-robot "kxrl2l5a3h2" :model nil :viewer nil :ri nil)))'
rec compare-kxrl2l5a3h2 $STPS/kxrl2l5a3h2.stp ":compare *orig* :size 640 :lra 10 :rotate 15 :uda 10" "$KXR"
for r in kxrl2l6a6h2 kxrl2l2a6h2 kxrl4b2 kxrl4c kxrl6 kxra6g; do
  rec $r $STPS/$r.stp "" "(progn)"
done
for r in sample-robot sample-arm sample-hand sample-2dof-closed-link-robot; do
  rec $r $STPS/irteus-demo/$r.stp "" "(progn)"
done
