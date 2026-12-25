#!/bin/bash
# run_walk_irt.sh robot traj.json out.mp4   (traj.json = omni_eval.py --qpos-out)
H=$(cd $(dirname $0); pwd); case $3 in /*) O=$3;; *) O=$PWD/$3;; esac; F=$H/frames/$1; rm -rf $F; mkdir -p $F
python3 $H/qpos2l.py $2 $F/walk.l 1
cd ~/kxreus && timeout 1800 xvfb-run -a -s "-screen 0 1280x1024x24" irteusgl $H/rec_walk_irt.l "(load \"$F/walk.l\")" "(rec-walk-irt \"$1\" \"$F\")" "(exit)" < /dev/null > $F.log 2>&1
grep "joints found" $F.log
python3 ~/kxreus/docs/kxr_wireless/tools/overlay.py $F $O $1 && rm -rf $F && echo "done $O"
