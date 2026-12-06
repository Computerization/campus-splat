"""Render an exported Gaussian PLY at the gsplat trainer's held-out COLMAP cameras."""

import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
import torch
from gsplat import rasterization
from plyfile import PlyData
from torchmetrics.functional.image import structural_similarity_index_measure


def load_gaussians(path: Path) -> dict:
    vertices = PlyData.read(str(path))["vertex"].data

    def fields(names):
        values = np.column_stack([vertices[name] for name in names])
        return torch.from_numpy(values).to(device="cuda", dtype=torch.float32)

    dc = fields([f"f_dc_{i}" for i in range(3)]).unsqueeze(1)
    count = sum(name.startswith("f_rest_") for name in vertices.dtype.names)
    colors = dc
    if count:
        rest = fields([f"f_rest_{i}" for i in range(count)]).reshape(len(vertices), 3, -1)
        colors = torch.cat([dc, rest.transpose(1, 2)], dim=1)
    return dict(means=fields(["x", "y", "z"]), scales=fields([f"scale_{i}" for i in range(3)]).exp(),
                quats=fields([f"rot_{i}" for i in range(4)]), opacities=fields(["opacity"]).flatten().sigmoid(),
                colors=colors, sh_degree=int(colors.shape[1]**.5) - 1)


@torch.inference_mode()
def render_view(model, parser, index, max_side, rasterize_mode, *, depth=False):
    camera_id = parser.camera_ids[index]
    if len(parser.params_dict[camera_id]):
        raise ValueError("Validation requires the undistorted COLMAP images")
    k = parser.Ks_dict[camera_id].copy()
    with Image.open(parser.image_paths[index]) as image:
        width, height = image.size
        ratio = min(1., max_side / max(width, height))
        w, h = max(1, round(width * ratio)), max(1, round(height * ratio))
        gt = np.asarray(image.convert("RGB").resize((w, h), Image.Resampling.LANCZOS))
    k[0] *= w / width
    k[1] *= h / height
    w2c = np.linalg.inv(parser.camtoworlds[index])
    rendered, alpha, _ = rasterization(
        **model, viewmats=torch.as_tensor(w2c[None], device="cuda", dtype=torch.float32),
        Ks=torch.as_tensor(k[None], device="cuda", dtype=torch.float32), width=w, height=h,
        packed=True, render_mode="RGB+ED" if depth else "RGB", rasterize_mode=rasterize_mode,
    )
    rgb = rendered[0, ..., :3].clamp(0, 1)
    ref = torch.as_tensor(gt.copy(), device="cuda").float() / 255
    mse = float((rgb - ref).square().mean())
    if not np.isfinite(mse):
        raise ValueError(f"Non-finite render for {parser.image_names[index]}")
    metrics = {"image": parser.image_names[index], "psnr_db": round(-10 * np.log10(max(mse, 1e-12)), 4)}
    if depth:
        # The standard 11x11 Gaussian SSIM window requires at least 11 pixels on both axes.
        metrics["ssim"] = (float(structural_similarity_index_measure(
            rgb.permute(2, 0, 1)[None], ref.permute(2, 0, 1)[None], data_range=1.0,
        )) if min(h, w) >= 11 else None)
        xyz = parser.points[parser.point_indices.get(parser.image_names[index], [])]
        cam = xyz @ w2c[:3, :3].T + w2c[:3, 3]
        cam = cam[cam[:, 2] > 0]
        uv = cam @ k.T
        uv = uv[:, :2] / uv[:, 2:3] - 0.5  # COLMAP's first pixel center is (0.5, 0.5).
        valid = (uv[:, 0] >= 0) & (uv[:, 0] < w-1) & (uv[:, 1] >= 0) & (uv[:, 1] < h-1)
        uv = uv[valid]
        metrics["sfm_samples"] = len(uv)
        if len(uv):
            x, y = uv.T
            ix, iy = x.astype(int), y.astype(int)
            dx, dy = x - ix, y - iy
            maps = torch.stack((rendered[0, ..., 3], alpha[0, ..., 0]), dim=-1).cpu().numpy()
            samples = sum(maps[iy+b, ix+a] * weight[:, None] for a, b, weight in (
                (0, 0, (1-dx)*(1-dy)), (1, 0, dx*(1-dy)), (0, 1, (1-dx)*dy), (1, 1, dx*dy)))
            ok = (samples[:, 1] >= .5) & (np.abs(samples[:, 0] / cam[valid, 2] - 1) <= .2)
            metrics["sfm_depth_inliers"] = int(ok.sum())
        else:
            metrics["sfm_depth_inliers"] = 0
    return metrics, gt, (rgb * 255).round().byte().cpu().numpy(), k


def evaluate_holdout(model, parser, indices, directory: Path, rasterize_mode, *, max_side=800, limit=64):
    """Score evenly spaced validation views. Choose illustrated examples only after scoring."""
    if not len(indices):
        raise ValueError("Trainer has no held-out views")
    selected = indices[np.linspace(0, len(indices)-1, min(limit, len(indices)), dtype=int)]
    rows = [render_view(model, parser, i, max_side, rasterize_mode, depth=True)[0] for i in selected]
    scores = [r["psnr_db"] for r in rows]
    ssim_values = [r["ssim"] for r in rows if r["ssim"] is not None]
    samples = sum(r["sfm_samples"] for r in rows)
    summary = {
        "evaluated": len(rows), "held_out": len(indices), "registered": len(parser.image_names),
        "max_side": max_side, "psnr_db": round(float(np.mean(scores)), 3),
        "psnr_p10_db": round(float(np.percentile(scores, 10)), 3),
        "ssim": round(float(np.mean(ssim_values)), 5) if ssim_values else None,
        "sfm_depth_inlier_fraction": round(sum(r["sfm_depth_inliers"] for r in rows) / samples, 5)
        if samples else None, "sfm_samples": samples,
    }
    directory.mkdir(parents=True, exist_ok=True)
    # Keep the photographic reference beside the same-camera render for the worst,
    # middle and best PSNR. Different source aspect ratios are common with phones.
    order = np.argsort(scores)
    examples = list(dict.fromkeys([order[0], order[len(order)//2], order[-1]]))
    sheet = Image.new("RGB", (800, 250 * len(examples)), "#20252a")
    draw = ImageDraw.Draw(sheet)
    for row, j in enumerate(examples):
        metrics, gt, render, _ = render_view(model, parser, selected[j], max_side, rasterize_mode)
        for col, array in enumerate((gt, render)):
            tile = Image.fromarray(array)
            tile.thumbnail((396, 222))
            sheet.paste(tile, (col*400 + (400-tile.width)//2, row*250))
        caption = f"Reference / render   {Path(metrics['image']).name}   {scores[j]:.2f} dB"
        draw.text((8, row*250+225), caption, fill="white")
    sheet.save(directory / "holdout.jpg", quality=90)
    report = {"summary": summary, "split": "gsplat validation images. SfM used all registered views.",
              "test_every": parser.test_every, "rasterize_mode": rasterize_mode, "views": rows}
    pending = directory / "holdout.json.tmp"
    pending.write_text(json.dumps(report, indent=2, allow_nan=False), encoding="utf-8")
    pending.replace(directory / "holdout.json")
    print(f"Held-out views: {summary}", flush=True)
    return summary
