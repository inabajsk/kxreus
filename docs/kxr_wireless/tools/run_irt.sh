#!/bin/bash
# run_irt.sh robot json spec out.mp4
H=$(cd $(dirname $0); pwd); F=$H/frames/$1; rm -rf $F; mkdir -p $F
python3 $H/json2l.py $1 $2 $3 $F/motion.l
cd ~/kxreus && timeout 900 xvfb-run -a -s "-screen 0 1280x1024x24" irteusgl $H/rec_irt.l "(load \"$F/motion.l\")" "(rec-irt \"$1\" \"$F\")" "(exit)" < /dev/null > $F.log 2>&1
grep "joints found" $F.log
python3 $H/overlay.py $F $4 $1 && rm -rf $F && echo "done $4"
