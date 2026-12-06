"""Evaluate a Gaussian PLY at held-out poses and choose an opening view."""

import argparse
import json
from pathlib import Path
import shutil
import sys
import uuid

import numpy as np
import torch
import yaml

from gsplat_validation import evaluate_holdout, load_gaussians, render_view

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.services.splat import preview_camera_candidates


def suppress_camera_floaters(path: Path, parser) -> int:
    """Suppress unsupported splats immediately next to a captured camera in the exported copy."""
    from plyfile import PlyData
    from scipy.spatial import cKDTree

    centers = parser.camtoworlds[:, :3, 3]
    clearance = np.zeros(len(centers))
    for i, name in enumerate(parser.image_names):
        tracks = parser.point_indices.get(name, [])
        if len(tracks) >= 30:
            depths = np.linalg.norm(parser.points[tracks] - centers[i], axis=1)
            clearance[i] = np.percentile(depths, 5)
    if not np.any(clearance):
        return 0
    cameras, surfaces = cKDTree(centers), cKDTree(parser.points)
    vertices = PlyData.read(str(path))["vertex"].data
    if not len(vertices):
        return 0
    remove = []
    for start in range(0, len(vertices), 200000):
        chunk = vertices[start:start + 200000]
        xyz = np.column_stack([chunk[k] for k in ("x", "y", "z")])
        distance, nearest = cameras.query(xyz, workers=4)
        # A tight radius (0.5% of the nearby observed surface distance) keeps
        # fine scene details that happen to be close to the path.
        close = np.flatnonzero((distance < .005 * clearance[nearest]) & (chunk["opacity"] > -80))
        if len(close):
            support, _ = surfaces.query(xyz[close], workers=4)
            sigma = np.exp(np.maximum.reduce([chunk[f"scale_{i}"][close] for i in range(3)]))
            unsupported = support > 3 * np.maximum(distance[close], sigma)
            remove.extend((start + close[unsupported]).tolist())
    del chunk, vertices
    if not remove:
        return 0
    # Publish atomically so an interrupted export cannot leave a partially edited PLY.
    # A sibling created normally inherits the export directory's read access.
    staged = path.with_name(f".{path.name}-{uuid.uuid4().hex}.tmp")
    temp = staged.open("xb")
    try:
        with temp, path.open("rb") as source:
            shutil.copyfileobj(source, temp, length=4 << 20)
        with staged.open("r+b") as stream:
            edited = PlyData.read(stream, mmap="r+")["vertex"].data
            if not isinstance(edited, np.memmap):
                raise ValueError("Expected a memory-mapped binary Gaussian PLY")
            edited["opacity"][remove] = -80
            edited.flush()
            del edited
        shutil.copymode(path, staged)
        staged.replace(path)
    finally:
        staged.unlink(missing_ok=True)
    return len(remove)


@torch.inference_mode()
def finalize_block(block: Path, trainer: Path, guard_camera_space: bool = False,
                   evaluation_dir: Path | None = None, *, standard_ply: bool = False,
                   test_every: int | None = None, rasterize_mode: str | None = None) -> None:
    if standard_ply:
        if test_every is None or test_every < 2:
            raise ValueError("--standard-ply requires --test-every >= 2")
        if rasterize_mode not in ("classic", "antialiased"):
            raise ValueError("--standard-ply requires --rasterize-mode classic or antialiased")
        if guard_camera_space:
            raise ValueError("--guard-camera-space requires a gsplat training configuration")
        normalize = False
        suppress = False
    else:
        if test_every is not None or rasterize_mode is not None:
            raise ValueError("--test-every and --rasterize-mode require --standard-ply")
        # BaseLoader preserves scalar strings without constructing Python object tags.
        config = yaml.load((block / "gs_model/cfg.yml").read_text(encoding="utf-8"), Loader=yaml.BaseLoader)
        normalize = config["normalize_world_space"] == "true"
        test_every = int(config["test_every"])
        rasterize_mode = "antialiased" if config.get("antialiased") == "true" else "classic"
        suppress = guard_camera_space and config.get("depth_loss") == "true"

    sys.path.insert(0, str(trainer.resolve().parent))
    from datasets.colmap import Dataset, Parser

    parser = Parser(str(block / "dense"), factor=1, normalize=normalize, test_every=test_every)
    path = block / "point_cloud.ply"
    if evaluation_dir is None and suppress:
        count = suppress_camera_floaters(path, parser)
        print(f"Suppressed {count} unsupported near-camera Gaussians", flush=True)
    model = load_gaussians(path)
    validation = Dataset(parser, split="val")
    evaluate_holdout(model, parser, validation.indices, evaluation_dir or block, rasterize_mode)
    if evaluation_dir is not None:
        return
    index = {name: i for i, name in enumerate(parser.image_names)}
    results = []
    for view in preview_camera_candidates(block / "sparse"):
        i = index[view["image"]]
        c2w = parser.camtoworlds[i]
        metrics, reference, _, k = render_view(model, parser, i, 720, rasterize_mode)
        h, w = reference.shape[:2]
        results.append({**metrics, "position": c2w[:3, 3].tolist(),
                        "target": (c2w[:3, 3] + c2w[:3, 2]).tolist(), "up": (-c2w[:3, 1]).tolist(),
                        "horizontal_fov_deg": float(np.degrees(2 * np.arctan(min(k[0, 2], w-k[0, 2]) / k[0, 0]))),
                        "vertical_fov_deg": float(np.degrees(2 * np.arctan(min(k[1, 2], h-k[1, 2]) / k[1, 1])))})
    if not results:
        return
    # Prefer room coverage once fidelity is sufficient. Plain walls otherwise
    # win on PSNR even when a detailed overview is rendered accurately.
    floor = min(30.0, max(view["psnr_db"] for view in results) - 3)
    selected = next(view for view in results if view["psnr_db"] >= floor)
    target = block / "preview_camera.json"
    pending = target.with_suffix(".tmp")
    pending.write_text(json.dumps(selected), encoding="utf-8")
    pending.replace(target)
    print(f"Preview camera: {selected['image']} ({selected['psnr_db']} dB, {len(results)} views checked)")


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--block", required=True, type=Path)
    cli.add_argument("--trainer", required=True, type=Path)
    cli.add_argument("--guard-camera-space", action="store_true")
    cli.add_argument("--standard-ply", action="store_true",
                     help="Use block/point_cloud.ply in the original COLMAP frame with no normalization")
    cli.add_argument("--test-every", type=int, help="Hold out every Nth sorted camera for a standard PLY")
    cli.add_argument("--rasterize-mode", choices=["classic", "antialiased"], help="Renderer for a standard PLY")
    cli.add_argument("--evaluate-only", type=Path, metavar="REPORT_DIR",
                     help="Read an existing block and write validation results to this directory")
    args = cli.parse_args()
    finalize_block(args.block, args.trainer, args.guard_camera_space, args.evaluate_only,
                   standard_ply=args.standard_ply, test_every=args.test_every, rasterize_mode=args.rasterize_mode)
