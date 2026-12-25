#!/usr/bin/env python3
"""rsl_rl の学習ログ (train.py の標準出力) から学習曲線を取り出して data/curves.json に書く。
usage: parse_curves.py out.json "表示名=log" ...   各点 [iteration, mean_reward, track_linear_velocity, fell_over]"""
import json, re, sys
out = {}
for arg in sys.argv[2:]:
    name, path = arg.split("=", 1)
    pts, cur = [], None
    for line in open(path, errors="replace"):
        m = re.search(r"Learning iteration (\d+)/", line)
        if m:
            if cur and len(cur) == 4: pts.append(cur)
            cur = [int(m.group(1))]
            continue
        if cur is None: continue
        for key, idx in (("Mean reward:", 1), ("Episode_Reward/track_linear_velocity:", 2), ("Episode_Termination/fell_over:", 3)):
            if key in line and len(cur) == idx:
                cur.append(float(line.split(key)[1].split()[0]))
    if cur and len(cur) == 4: pts.append(cur)
    out[name] = pts
    print(name, len(pts), "points")
json.dump(out, open(sys.argv[1], "w"))
