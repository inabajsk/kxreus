#!/bin/bash
# ft6: forward-only commands (KXR_OMNI_RANGE=0 -> vx in [v_min, v_max]) from ft4, 2000 it; ft7: back to omni from ft6, 3000 it
cd ~/kxr_wireless_sim
EXTRA="KXR_OMNI_RANGE=0" AGENT="--agent.algorithm.entropy-coef 0.005" ./run_l2sft.sh ft6 2026-12-25_05-12-20_kxrl2s-ft4 model_14996.pt 2000
D=$(basename $(ls -d walking-kxr-rl/logs/rsl_rl/kxrl2s_walk/*kxrl2s-ft6 | tail -1)); C=$(basename $(ls walking-kxr-rl/logs/rsl_rl/kxrl2s_walk/$D/model_*.pt | sort -V | tail -1))
EXTRA="KXR_OMNI_STD=0.1" AGENT="--agent.algorithm.entropy-coef 0.003" ./run_l2sft.sh ft7 $D $C 3000
