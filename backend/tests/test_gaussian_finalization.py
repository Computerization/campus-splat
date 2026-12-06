"""CPU coverage for choosing a PLY coordinate frame, split, renderer and preview."""
import importlib.util
import json
from pathlib import Path
import sys
from types import SimpleNamespace
from unittest.mock import Mock

import numpy as np
import pytest


@pytest.fixture
def pipeline(monkeypatch):
    parser = SimpleNamespace(image_names=["view.jpg"], camtoworlds=np.eye(4)[None])
    parser.camtoworlds[0, :3, 3] = [4, 8, 12]
    colmap = SimpleNamespace(Parser=Mock(return_value=parser),
                             Dataset=Mock(return_value=SimpleNamespace(indices=[0])))
    validation = SimpleNamespace(load_gaussians=Mock(return_value="model"), evaluate_holdout=Mock(),
        render_view=Mock(return_value=({"image": "view.jpg", "psnr_db": 40.},
            np.zeros((6, 8, 3)), None, np.array([[5, 0, 4], [0, 5, 3], [0, 0, 1]]))))
    # The backend environment calls the external gsplat environment for CUDA work.
    monkeypatch.setitem(sys.modules, "torch", SimpleNamespace(inference_mode=lambda: lambda func: func))
    monkeypatch.setitem(sys.modules, "gsplat_validation", validation)
    monkeypatch.setitem(sys.modules, "datasets.colmap", colmap)
    monkeypatch.setattr(sys, "path", sys.path.copy())
    spec = importlib.util.spec_from_file_location("finalizer", Path(__file__).resolve().parents[1] /
                                                 "scripts/finalize_gsplat.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module.preview_camera_candidates = Mock(return_value=[{"image": "view.jpg"}])
    module.suppress_camera_floaters = Mock(return_value=1)
    return module, colmap, validation


@pytest.mark.parametrize("report_only", [False, True])
def test_original_frame_holdout_and_preview(tmp_path, pipeline, report_only):
    module, colmap, validation = pipeline
    report = tmp_path / "reports" if report_only else None
    module.finalize_block(tmp_path, tmp_path / "simple_trainer.py", evaluation_dir=report,
                          standard_ply=True, test_every=8, rasterize_mode="classic")
    assert not (tmp_path / "gs_model/cfg.yml").exists()
    colmap.Parser.assert_called_once_with(str(tmp_path / "dense"), factor=1, normalize=False, test_every=8)
    validation.evaluate_holdout.assert_called_once_with("model", colmap.Parser.return_value, [0],
                                                       report or tmp_path, "classic")
    module.suppress_camera_floaters.assert_not_called()
    preview = tmp_path / "preview_camera.json"
    if report_only:
        assert not preview.exists()
        validation.render_view.assert_not_called()
    else:
        camera = json.loads(preview.read_text())
        assert camera["position"] == [4, 8, 12]
        assert camera["target"] == [4, 8, 13]
        assert camera["up"] == [0, -1, 0]


@pytest.mark.parametrize("report_only", [False, True])
def test_gsplat_configuration_controls_legacy_behavior(tmp_path, pipeline, report_only):
    module, colmap, validation = pipeline
    (tmp_path / "gs_model").mkdir()
    (tmp_path / "gs_model/cfg.yml").write_text(
        "normalize_world_space: true\ntest_every: 11\nantialiased: true\ndepth_loss: true\n")
    report = tmp_path / "evaluation" if report_only else None
    module.finalize_block(tmp_path, tmp_path / "simple_trainer.py", True, report)
    colmap.Parser.assert_called_once_with(str(tmp_path / "dense"), factor=1, normalize=True, test_every=11)
    assert validation.evaluate_holdout.call_args.args[-1] == "antialiased"
    assert module.suppress_camera_floaters.call_count == (0 if report_only else 1)


@pytest.mark.parametrize("kwargs", [
    {"standard_ply": True, "test_every": 8},
    {"standard_ply": True, "test_every": 1, "rasterize_mode": "classic"},
    {"standard_ply": True, "test_every": 8, "rasterize_mode": "classic", "guard_camera_space": True},
    {"test_every": 8}, {"rasterize_mode": "classic"},
])
def test_rejects_ambiguous_options(tmp_path, pipeline, kwargs):
    module, colmap, _ = pipeline
    with pytest.raises(ValueError):
        module.finalize_block(tmp_path, tmp_path / "simple_trainer.py", **kwargs)
    colmap.Parser.assert_not_called()
