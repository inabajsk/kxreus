#!/usr/bin/env python3
"""Rebuild an rsl_rl checkpoint from an M5 upload .bin (inverse of export_policy_upload.py),
so a distributed policy can be replayed in omni_eval.py.  The .bin carries mean/inv_std and
int16 weights; the template .pt (same robot/network) supplies everything else.
usage: bin2pt.py <template.pt> <policy.bin> <out.pt>"""
import sys, numpy as np, torch
tpl, binf, out = sys.argv[1:4]
ck = torch.load(tpl, map_location="cpu", weights_only=False)
a = ck["actor_state_dict"]
names = sorted({k.rsplit(".", 1)[0] for k in a if k.startswith("mlp.") and k.endswith("weight")},
               key=lambda s: int(s.split(".")[1]))
shapes = [tuple(a[n + ".weight"].shape) for n in names]
obs = shapes[0][1]; L = len(shapes)
buf = open(binf, "rb").read()
need = obs * 8 + L * 8 + sum(o * i * 2 + o * 2 for o, i in shapes)
assert len(buf) == need, (len(buf), need)
p = 0
def take(n, dt):
  global p
  v = np.frombuffer(buf, dtype=dt, count=n, offset=p); p += v.nbytes; return v
mean = take(obs, "<f4"); inv = take(obs, "<f4"); ws = take(L, "<f4"); bs = take(L, "<f4")
eps = 1e-2
a["obs_normalizer._mean"] = torch.tensor(mean, dtype=torch.float32).reshape(1, -1)
std = 1.0 / inv.astype(np.float64) - eps
a["obs_normalizer._std"] = torch.tensor(std, dtype=torch.float32).reshape(1, -1)
a["obs_normalizer._var"] = a["obs_normalizer._std"] ** 2
for k, (n, (o, i)) in enumerate(zip(names, shapes)):
  w = take(o * i, "<i2").astype(np.float32).reshape(o, i) * ws[k]
  b = take(o, "<i2").astype(np.float32) * bs[k]
  a[n + ".weight"] = torch.tensor(w); a[n + ".bias"] = torch.tensor(b)
assert p == len(buf)
ck["iter"] = 0
torch.save(ck, out)
print("wrote", out, "obs", obs, "layers", shapes, "min std", std.min())
