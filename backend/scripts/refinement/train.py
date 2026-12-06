"""Warm-start an SH3 field using original-image detail and sparse inverse depth."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import time
import sys

from gsplat import rasterization
import numpy as np
import torch
import torch.nn.functional as F

from ply_state import Source, load, optimizer, save
from views import TrainingViews


def digest(path):
    result = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(8 << 20), b""):
            result.update(chunk)
    return result.hexdigest()


def configure(params, opt, step, total, fixed_geometry=False):
    geometry = step > 500 and not fixed_geometry
    params["means"].requires_grad_(geometry)
    params["scales"].requires_grad_(geometry)
    decay = 0.25 ** ((step - 1) / max(1, total - 1))
    for group in opt.param_groups:
        start = 500 if group["name"] in ("means", "scales") else 0
        ramp = min(1., 0.2 + 0.8 * max(0, step - start - 1) / 100)
        group["lr"] = group["initial_lr"] * decay * ramp


def structural_similarity(rendered, target):
    rendered = rendered.permute(0, 3, 1, 2)
    target = target.permute(0, 3, 1, 2)
    try:
        from fused_ssim import fused_ssim
    except ModuleNotFoundError as exc:
        if exc.name != "fused_ssim":
            raise
        from pytorch_msssim import ssim
        return ssim(rendered, target, data_range=1., size_average=True, nonnegative_ssim=False)
    return fused_ssim(rendered, target, padding="valid")


def loss_for(params, view, scale):
    def gpu(array):
        return torch.from_numpy(array).cuda()

    target = gpu(view["pixels"])[None].float() / 255
    _, height, width, _ = target.shape
    rendered, _, _ = rasterization(
        means=params["means"], quats=params["quats"], scales=params["scales"].exp(),
        opacities=params["opacities"].sigmoid(), colors=torch.cat((params["sh0"], params["shN"]), 1),
        viewmats=gpu(view["w2c"])[None], Ks=gpu(view["K"])[None], width=width, height=height,
        sh_degree=3, packed=True, render_mode="RGB+ED", rasterize_mode="classic",
        near_plane=.01, far_plane=1e10,
    )
    color = rendered[..., :3]
    l1 = F.l1_loss(color, target)
    ssim = structural_similarity(color, target)
    depth = l1.new_zeros(())
    if len(view["depth"]):
        uv = gpu(view["uv"])
        grid = (uv / uv.new_tensor([width - 1, height - 1]) * 2 - 1)[None, :, None, :]
        values = F.grid_sample(rendered[..., 3:4].permute(0, 3, 1, 2), grid,
                               align_corners=True).flatten()
        disparity = torch.where(values > 0, values.clamp_min(1e-6).reciprocal(), torch.zeros_like(values))
        depth = (disparity - gpu(view["depth"]).reciprocal()).abs().mean() * scale
    return .8 * l1 + .2 * (1 - ssim) + .05 * depth, (l1, ssim, depth)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--steps", type=int, choices=[10000], default=10000)
    for key in ("out", "source", "dense", "high", "originals"):
        cli.add_argument("--" + key, type=Path, required=True)
    args = cli.parse_args()
    torch.set_num_threads(2)
    views = TrainingViews(args.dense, args.high, args.originals)
    plan = views.schedule(args.steps)
    used = {name for _, name in plan}
    if views.held.intersection(used):
        raise ValueError("Unexpected held-out training camera")
    args.out.mkdir(exist_ok=False, parents=True)
    np.random.seed(42)
    torch.manual_seed(42)
    source = Source(args.source)
    params = load(source, "cuda")
    opt = optimizer(params, views.scale)
    schedule_file = args.out / "schedule.json"
    schedule_file.write_bytes(json.dumps(plan).encode("utf-8"))
    info = dict(
        initial_ply=str(source.path), initial_ply_sha256=digest(source.path), gaussians=source.count,
        source_bytes=source.path.stat().st_size, ancillary_fields=source.extras, degree=3, mode="classic",
        sh0_peak_lr=.0004, shN_peak_lr=.00002, means_peak_lr=4e-7 * views.scale, scales_peak_lr=.00006,
        scene_scale=views.scale, steps=args.steps, heldout_overlap=0, train_count=len(used),
        registered=len(views.roster), heldout=len(views.held), detail_candidates=len(views.high),
        schedule_sha256=digest(schedule_file), seed=42, geometry_start_step=501,
        l1_weight=.8, ssim_weight=.2, inverse_depth_weight=.05,
    )
    config_file = args.out / "config.json"
    config_file.write_text(json.dumps(info, indent=2), encoding="utf-8")
    start = time.perf_counter()
    with (args.out / "progress.jsonl").open("w", encoding="utf-8", buffering=1) as log, ThreadPoolExecutor(max_workers=1) as pool:
        pending = pool.submit(views.load, plan[0])
        for step in range(1, args.steps + 1):
            view = pending.result()
            if step < args.steps:
                pending = pool.submit(views.load, plan[step])
            configure(params, opt, step, args.steps)
            opt.zero_grad(set_to_none=True)
            loss, parts = loss_for(params, view, views.scale)
            if not torch.isfinite(loss):
                raise ValueError(f"Nonfinite loss at step {step}")
            loss.backward()
            opt.step()
            if step == 1 or step % 100 == 0:
                l1, ssim, depth = (float(value.detach()) for value in parts)
                record = dict(step=step, loss=float(loss.detach()), l1=l1, ssim=ssim, disparity=depth,
                              name=view["name"], res=view["res"], seconds=round(time.perf_counter()-start, 2))
                log.write(json.dumps(record) + "\n")
                print(record, flush=True)
    final = args.out / f"point_cloud_{args.steps}.ply"
    save(params, final, source)
    info.update(completed_steps=args.steps, final_ply_sha256=digest(final))
    config_file.write_text(json.dumps(info, indent=2), encoding="utf-8")


if __name__ == "__main__":
    if sys.argv[1:] == ["--check-runtime"]:
        if not torch.cuda.is_available():
            raise RuntimeError("Original-image refinement requires CUDA")
        dummy = torch.zeros((1, 16, 16, 3), device="cuda")
        structural_similarity(dummy, dummy)
    else:
        main()
