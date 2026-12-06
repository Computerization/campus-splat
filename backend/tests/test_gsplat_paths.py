"""Reproduce Windows path lookup without importing the GPU trainer."""

import importlib.util
import ntpath
import posixpath
from pathlib import Path
from types import SimpleNamespace

import pytest


spec = importlib.util.spec_from_file_location(
    "patch_gsplat_paths",
    Path(__file__).resolve().parents[2] / "scripts" / "patch_gsplat_paths.py",
)
patcher = importlib.util.module_from_spec(spec)
spec.loader.exec_module(patcher)


@pytest.mark.parametrize("path_module", [ntpath, posixpath])
def test_colmap_subfolder_names_match_after_install(tmp_path, path_module):
    parser = tmp_path / "examples" / "datasets" / "colmap.py"
    parser.parent.mkdir(parents=True)
    parser.write_text(
        "def _get_rel_paths(path_dir):\n"
        "    paths = []\n"
        "    for dp, dn, fn in os.walk(path_dir):\n"
        "        for f in fn:\n"
        f"            {patcher.ORIGINAL}\n"
        "    return paths\n",
        encoding="utf-8",
    )
    patcher.patch_colmap_parser(tmp_path)
    patched = parser.read_bytes()
    patcher.patch_colmap_parser(tmp_path)
    assert parser.read_bytes() == patched
    folders = ["UnknownCamera_6144x8192", "AppleIPhone16_4284x5712"]
    namespace = {
        "os": SimpleNamespace(
            path=path_module,
            walk=lambda root: [
                (path_module.join(root, folder), [], ["000000.jpg"])
                for folder in folders
            ],
        )
    }
    exec(compile(patched, str(parser), "exec"), namespace)
    names = namespace["_get_rel_paths"]("images")
    assert names == [f"{folder}/000000.jpg" for folder in folders]


def test_unknown_parser_is_not_silently_rewritten(tmp_path):
    parser = tmp_path / "examples" / "datasets" / "colmap.py"
    parser.parent.mkdir(parents=True)
    parser.write_text("# changed upstream\n", encoding="utf-8")
    with pytest.raises(RuntimeError, match="Unrecognized"):
        patcher.patch_colmap_parser(tmp_path)
    assert parser.read_text(encoding="utf-8") == "# changed upstream\n"


def test_depth_patch_preserves_empty_tracks_and_is_idempotent(tmp_path):
    parser = tmp_path / "examples/datasets/colmap.py"
    trainer = tmp_path / "examples/simple_trainer.py"
    parser.parent.mkdir(parents=True)
    parser.write_text("point_indices = self.parser.point_indices[image_name]\n")
    trainer.write_text(
        "disp = torch.where(depths > 0.0, 1.0 / depths, torch.zeros_like(depths))\n"
        "depthloss = F.l1_loss(disp, disp_gt) * self.scene_scale\n"
    )
    patcher.patch_depth_supervision(tmp_path)
    patched = trainer.read_bytes()
    patcher.patch_depth_supervision(tmp_path)
    assert trainer.read_bytes() == patched
    assert "clamp_min" in trainer.read_text()
    assert "max(1, disp_gt.numel())" in trainer.read_text()
    context = {"self": SimpleNamespace(parser=SimpleNamespace(point_indices={})), "image_name": "empty.jpg"}
    exec(compile(parser.read_text(), str(parser), "exec"), context)
    assert context["point_indices"] == []


def test_opacity_resets_fire_only_on_positive_multiples(tmp_path):
    strategy = tmp_path / "default.py"
    strategy.write_text("def step_fn(self, step):\n"
                        "    if step % self.reset_every == 0 & step > 0:\n"
                        "        return True\n")
    patcher.patch_opacity_reset(strategy)
    fixed = strategy.read_bytes()
    patcher.patch_opacity_reset(strategy)
    assert strategy.read_bytes() == fixed
    context = {}
    exec(compile(fixed, str(strategy), "exec"), context)
    owner = SimpleNamespace(reset_every=3000)
    assert [i for i in range(15000) if context["step_fn"](owner, i)] == [3000, 6000, 9000, 12000]


def test_colmap_depth_samples_match_tensor_pixel_centres(tmp_path):
    import numpy as np

    parser = tmp_path / "examples/datasets/colmap.py"
    parser.parent.mkdir(parents=True)
    parser.write_text(
        "points = points_proj[:, :2] / points_proj[:, 2:3]  # (M, 2)\n"
        "selector = ((points[:, 0] >= 0) & (points[:, 0] < image.shape[1])"
        " & (points[:, 1] >= 0) & (points[:, 1] < image.shape[0]))\n"
    )
    patcher.patch_depth_pixel_centers(tmp_path)
    fixed = parser.read_bytes()
    patcher.patch_depth_pixel_centers(tmp_path)
    assert parser.read_bytes() == fixed
    context = {"image": np.zeros((3, 4)), "points_proj": np.array([
        [0.5, 0.5, 1], [3.5, 2.5, 1], [1.5, 1, 1], [0.25, 0.5, 1], [3.75, 2.5, 1]])}
    exec(compile(fixed, str(parser), "exec"), context)
    np.testing.assert_equal(context["points"][context["selector"]], [[0, 0], [3, 2], [1, 0.5]])


def test_windows_ssim_fallback_matches_training_arguments(tmp_path, monkeypatch):
    import sys
    from unittest.mock import Mock

    trainer = tmp_path / "examples/simple_trainer.py"
    trainer.parent.mkdir()
    trainer.write_text("from fused_ssim import fused_ssim\n")
    patcher.patch_optional_ssim(tmp_path)
    before = trainer.read_bytes()
    patcher.patch_optional_ssim(tmp_path)
    assert before == trainer.read_bytes()
    mock_ssim = Mock(return_value=0.875)
    monkeypatch.setitem(sys.modules, "fused_ssim", None)
    monkeypatch.setitem(sys.modules, "pytorch_msssim", SimpleNamespace(ssim=mock_ssim))
    scope = {}
    exec(compile(before, str(trainer), "exec"), scope)
    assert scope["fused_ssim"](1, 2, padding="valid") == 0.875
    mock_ssim.assert_called_once_with(1, 2, data_range=1.0, size_average=True, nonnegative_ssim=False)
