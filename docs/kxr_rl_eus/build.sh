#!/bin/bash
# docs/kxr_rl_eus/build.sh : ~/kxreus/rl/ の結果から media/・data/ を集めて kxr_rl_eus.pptx を作る
#   NODE_PATH（pptxgenjs のある node_modules）と SKILL_DIR（pptx スキルの apply_theme.js）は環境変数で替えられる
H=$(cd $(dirname $0); pwd); RL=${KXR_RL_DIR:-$HOME/kxreus/rl}; M=$H/media; D=$H/data; mkdir -p $M $D
vid() { [ -f "$1" ] || { echo "no $1"; return; }; cp "$1" $M/$2.mp4; ffmpeg -loglevel error -y -ss ${3:-3} -i $M/$2.mp4 -frames:v 1 $M/$2.png; }
last() { ls -tr $RL/$1/model_*_qpos.json 2>/dev/null | tail -1 | sed 's/_qpos.json//'; }
# 使ってみた例のジョブ: l4t-demo1（1500 回）→ l4t-demo2（追加学習 500 回）
A=l4t-demo1; B=l4t-demo2
vid $RL/$A/model_700.mp4 mj_mid; vid $RL/$A/irt_mid.mp4 irt_mid
vid $RL/$A/model_1499.mp4 mj_final; vid $RL/$A/irt_final.mp4 irt_final
FB=$(last $B); [ -n "$FB" ] && { vid $FB.mp4 mj_ft; cp $FB.json $D/$B"_final.json"; }
vid $RL/$B/irt.mp4 irt_ft
cp $RL/$A/model_700.json $D/$A"_model_700.json" 2>/dev/null; cp $RL/$A/model_1499.json $D/$A"_model_1499.json" 2>/dev/null
for j in $A $B; do cp $RL/$j/curve.csv $D/curve_$j.csv 2>/dev/null; done
export NODE_PATH=${NODE_PATH:-/home/inaba/jedy_sim_work/deck/node_modules}
export SKILL_DIR=${SKILL_DIR:-$(ls -d $HOME/.claude/skills/synced/*/pptx 2>/dev/null | head -1)}
cd $H && node build_deck.js "$@"
