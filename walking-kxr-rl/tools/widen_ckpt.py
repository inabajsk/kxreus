#!/usr/bin/env python3
"""Widen an rsl_rl checkpoint for observation terms appended at the END of
the actor / critic groups (kxr_rl/env_cfgs.py: $KXR_ACTOR_HIST,
$KXR_CRITIC_HEIGHT), so training can resume from a policy trained without them.

The new input columns of the first layer get ZERO weights, and the input
normaliser gets mean 0 / var 1 for them, so the widened network computes
exactly what the old one did -- the run starts from the same behaviour and
only learns to use the new inputs. Adam's moment estimates are widened with
zeros the same way (a fresh, unbiased start for those columns only).

    uv run tools/widen_ckpt.py old.pt new.pt --actor-dim 317 --critic-dim 193
"""
import argparse
import torch


def widen_cols(t, n_new, fill=0.0):
  pad = torch.full((*t.shape[:-1], n_new - t.shape[-1]), fill, dtype=t.dtype)
  return torch.cat([t, pad], dim=-1)


def main():
  ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
  ap.add_argument("src"); ap.add_argument("dst")
  ap.add_argument("--actor-dim", type=int, required=True)
  ap.add_argument("--critic-dim", type=int, required=True)
  a = ap.parse_args()
  d = torch.load(a.src, map_location="cpu", weights_only=False)
  shapes = {}
  for key, dim in (("actor_state_dict", a.actor_dim), ("critic_state_dict", a.critic_dim)):
    sd = d[key]
    old = sd["mlp.0.weight"].shape[1]
    if dim < old:
      raise SystemExit(f"{key}: target {dim} < current {old}")
    shapes[(sd["mlp.0.weight"].shape[0], old)] = dim
    sd["mlp.0.weight"] = widen_cols(sd["mlp.0.weight"], dim, 0.0)
    sd["obs_normalizer._mean"] = widen_cols(sd["obs_normalizer._mean"], dim, 0.0)
    sd["obs_normalizer._var"] = widen_cols(sd["obs_normalizer._var"], dim, 1.0)
    sd["obs_normalizer._std"] = widen_cols(sd["obs_normalizer._std"], dim, 1.0)
    print(f"{key}: {old} -> {dim} inputs")
  # Adam state: widen every moment tensor shaped like a first layer we widened
  for st in d["optimizer_state_dict"]["state"].values():
    for k in ("exp_avg", "exp_avg_sq"):
      t = st.get(k)
      if t is not None and t.dim() == 2 and tuple(t.shape) in shapes:
        st[k] = widen_cols(t, shapes[tuple(t.shape)], 0.0)
  torch.save(d, a.dst)
  print("wrote", a.dst)


if __name__ == "__main__":
  main()
