#!/bin/bash
# docs/kxr_mujoco_collision/build.sh : data/ と media/ から kxr_mujoco_collision.pptx を作る（先に tools/render_all.sh <gen-dir>）
H=$(cd $(dirname $0); pwd)
export NODE_PATH=${NODE_PATH:-/home/inaba/jedy_sim_work/deck/node_modules}
export SKILL_DIR=${SKILL_DIR:-$(ls -d $HOME/.claude/skills/synced/*/pptx 2>/dev/null | head -1)}
cd $H && node build_deck.js "$@"
