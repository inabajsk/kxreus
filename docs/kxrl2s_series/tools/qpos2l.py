#!/usr/bin/env python3
"""omni_eval.py --qpos-out の JSON を rec_walk_irt.l が読む EusLisp 形式に変換する。
usage: qpos2l.py traj.json out.l [step]"""
import json, sys
d = json.load(open(sys.argv[1])); step = int(sys.argv[3]) if len(sys.argv) > 3 else 1
with open(sys.argv[2], "w") as f:
    f.write('(setq *walk-joints* (list %s))\n' % " ".join('"%s"' % n.split("/")[-1] for n in d["joints"]))
    f.write("(setq *walk-fps* %g)\n(setq *walk-frames* (list\n" % (d["fps"] / step))
    for fr in d["frames"][::step]:
        c = fr["cmd"]
        f.write(' (list "%s  vx%+.2f vy%+.2f wz%+.2f" #f(%s) #f(%s) #f(%s))\n' % (
            fr["seg"], c[0], c[1], c[2], " ".join("%g" % v for v in fr["pos"]),
            " ".join("%g" % v for v in fr["quat"]), " ".join("%g" % v for v in fr["q"])))
    f.write("))\n")
