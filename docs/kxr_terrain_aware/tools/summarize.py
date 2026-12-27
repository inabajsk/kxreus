#!/usr/bin/env python3
"""raw/ の評価 JSON と学習ログから summary.json を作る（collect.sh から呼ぶ）。"""
import glob, json, os, re, sys
raw, R = sys.argv[1], sys.argv[2]
RUNS = {"base": ("", f"{R}_ftsweep.log"), "tsB": ("tsB_", f"{R}_tsB.log"), "tsAB": ("tsAB_", f"{R}_tsAB.log")}
TER = ["rough", "slope_up", "stairs_up", "stairs_down"]

def seg(d, name):
  for s in d["segments"]:
    if s["segment"] == name:
      return s["achieved_mean"]

def curve(log):
  """(iteration, terrain_level) を学習ログから。iteration は再開からの回数"""
  out, it0, it = [], None, None
  if not os.path.exists(log):
    return out
  for line in open(log, errors="replace"):
    m = re.search(r"Learning iteration (\d+)/", line)
    if m:
      it = int(m.group(1)); it0 = it if it0 is None else it0
    m = re.search(r"Curriculum/terrain_levels: ([0-9.]+)", line)
    if m and it is not None:
      out.append([it - it0, float(m.group(1))])
  return out[::25] + out[-1:]

res = {"robot": R, "runs": {}}
for run, (pre, log) in RUNS.items():
  pts = {}
  for f in glob.glob(f"{raw}/sc_{R}_{pre}[0-9]*.json"):
    k = int(re.search(rf"sc_{re.escape(R)}_{pre}(\d+)\.json", f).group(1))
    d = json.load(open(f)); p = pts.setdefault(k, {})
    p["flat"] = {"fwd": seg(d, "FORWARD")[0], "fall": d["fall_rate_any"]}
  for f in glob.glob(f"{raw}/tr_{R}_{pre}[0-9]*_*.json"):
    m = re.search(rf"tr_{re.escape(R)}_{pre}(\d+)_(\w+)\.json", f)
    k, T = int(m.group(1)), m.group(2)
    if T not in TER:
      continue
    d = json.load(open(f)); p = pts.setdefault(k, {})
    p[T] = {"fwd": seg(d, "FORWARD")[0], "fall": d["fall_rate_any"]}
  res["runs"][run] = {"evals": {str(k): pts[k] for k in sorted(pts)}, "curve": curve(f"{raw}/{log}")}
json.dump(res, sys.stdout, indent=1)
