"""Apply the tested COLMAP and trainer fixes to the Windows gsplat installation."""

from pathlib import Path
import sys


ORIGINAL = "paths.append(os.path.relpath(os.path.join(dp, f), path_dir))"
FIXED = 'paths.append(os.path.relpath(os.path.join(dp, f), path_dir).replace("\\\\", "/"))'


def patch_colmap_parser(repo_dir: Path) -> None:
    parser = repo_dir / "examples" / "datasets" / "colmap.py"
    source = parser.read_text(encoding="utf-8")
    if FIXED in source:
        return
    if source.count(ORIGINAL) != 1:
        raise RuntimeError(
            f"Unrecognized gsplat parser in {parser}; check its relative-path "
            "normalization before training on Windows."
        )
    parser.write_text(source.replace(ORIGINAL, FIXED), encoding="utf-8")


def patch_depth_supervision(repo_dir: Path) -> None:
    """A registered image can lose all its observations during geometric filtering."""
    changes = {
        repo_dir / "examples/datasets/colmap.py": [
            ("point_indices = self.parser.point_indices[image_name]",
             "point_indices = self.parser.point_indices.get(image_name, [])"),
        ],
        repo_dir / "examples/simple_trainer.py": [
            ("disp = torch.where(depths > 0.0, 1.0 / depths, torch.zeros_like(depths))",
             "disp = torch.where(depths > 0.0, depths.clamp_min(1e-6).reciprocal(), torch.zeros_like(depths))"),
            ("depthloss = F.l1_loss(disp, disp_gt) * self.scene_scale",
             "depthloss = (disp - disp_gt).abs().sum() * self.scene_scale / max(1, disp_gt.numel())"),
        ],
    }
    for path, replacements in changes.items():
        source = path.read_text(encoding="utf-8")
        updated = source
        for old, new in replacements:
            if new in updated:
                continue
            if updated.count(old) != 1:
                raise RuntimeError(f"Unrecognized gsplat depth supervision in {path.name}")
            updated = updated.replace(old, new)
        if updated != source:
            path.write_text(updated, encoding="utf-8")


def patch_depth_pixel_centers(repo_dir: Path) -> None:
    parser = repo_dir / "examples/datasets/colmap.py"
    source = parser.read_text(encoding="utf-8")
    # COLMAP measures from the upper left corner. grid_sample with
    # align_corners=True measures from the centre of the upper left pixel.
    old = "points = points_proj[:, :2] / points_proj[:, 2:3]  # (M, 2)"
    new = "points = points_proj[:, :2] / points_proj[:, 2:3] - 0.5  # pixel-centre indices"
    changes = [(old, new), ("(points[:, 0] < image.shape[1])", "(points[:, 0] <= image.shape[1] - 1)"),
               ("(points[:, 1] < image.shape[0])", "(points[:, 1] <= image.shape[0] - 1)")]
    updated = source
    for before, after in changes:
        if after in updated:
            continue
        if updated.count(before) != 1:
            raise RuntimeError(f"Unrecognized sparse-depth projection in {parser}")
        updated = updated.replace(before, after)
    if updated != source:
        parser.write_text(updated, encoding="utf-8")


def patch_opacity_reset(strategy: Path) -> None:
    old = "if step % self.reset_every == 0 & step > 0:"
    new = "if step % self.reset_every == 0 and step > 0:"
    source = strategy.read_text(encoding="utf-8")
    if new in source and old not in source:
        return
    if source.count(old) != 1:
        raise RuntimeError(f"Unrecognized opacity reset condition in {strategy}")
    strategy.write_text(source.replace(old, new), encoding="utf-8")


def patch_optional_ssim(repo_dir: Path) -> None:
    trainer = repo_dir / "examples/simple_trainer.py"
    source = trainer.read_text(encoding="utf-8")
    old = "from fused_ssim import fused_ssim"
    new = '''try:
    from fused_ssim import fused_ssim
except ModuleNotFoundError as exc:
    if exc.name != "fused_ssim":
        raise
    from pytorch_msssim import ssim

    def fused_ssim(a, b, padding="valid"):
        if padding != "valid":
            raise ValueError("Expected valid-window SSIM")
        return ssim(a, b, data_range=1.0, size_average=True, nonnegative_ssim=False)'''
    if new in source:
        return
    if source.count(old) != 1:
        raise RuntimeError(f"Unrecognized SSIM import in {trainer}")
    trainer.write_text(source.replace(old, new), encoding="utf-8")


if __name__ == "__main__":
    from importlib.util import find_spec

    repo = Path(sys.argv[1]).resolve()
    installed = find_spec("gsplat")
    if installed is None or not installed.origin:
        raise RuntimeError("Run this patch with the Python interpreter used for training.")
    patch_colmap_parser(repo)
    patch_depth_supervision(repo)
    patch_depth_pixel_centers(repo)
    patch_optional_ssim(repo)
    for package in {repo / "gsplat", Path(installed.origin).resolve().parent}:
        patch_opacity_reset(package / "strategy/default.py")
    print("gsplat COLMAP paths, sparse-depth samples and opacity resets are ready.")
