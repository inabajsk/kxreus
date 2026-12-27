#!/bin/bash
# docs/kxr_terrain_aware/build.sh : data/summary.json と media/ から kxr_terrain_aware.pptx を作る（先に tools/collect.sh と tools/make_videos.sh）
H=$(cd $(dirname $0); pwd)
export NODE_PATH=${NODE_PATH:-/home/inaba/jedy_sim_work/deck/node_modules}
export SKILL_DIR=${SKILL_DIR:-$(ls -d $HOME/.claude/skills/synced/*/pptx 2>/dev/null | head -1)}
cd $H && node build_deck.js "$@"
