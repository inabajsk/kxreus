#!/bin/bash
# 比べる相手（ft_sweep）の最後の重みで上り階段の動画を作る（ts_sweep と同じ条件）
R=$1; cd ~/kxr_wireless_sim/walking-kxr-rl
export PATH=$HOME/.local/bin:$PATH KXREUS_ROOT=$HOME/kxr_wireless_sim/kxreus_assets WANDB_MODE=disabled MUJOCO_GL=egl CUDA_VISIBLE_DEVICES=0 KXR_OMNI_RANGE=0.3 KXR_FOOT_SITE=centre
D=$(ls -d logs/rsl_rl/${R}_rough/*$R-ftsweep | tail -1); C=$(ls $D/model_*.pt | sort -t_ -k2 -n | tail -1)
for T in stairs_up; do
  uv run tools/omni_eval.py --robot $R --checkpoint $C --task-mode rough --terrain $T --difficulty 0.8 --video out/sweep/${R}_$T.mp4 --label "$R terrain ft +3000 it $T d=0.8" --width 640 --height 480 --fps 25 > out/sweep/${R}_$T.evlog 2>&1
done
echo "BASEVID $C $(date)" >> ../alt/${R}_ftsweep.log
