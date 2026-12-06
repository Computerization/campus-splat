"""Exercise the COLMAP path rather than the demo-only reconstruction report."""

import time
from pathlib import Path

import pytest

from app import config
from app.database import SessionLocal
from app.models import Checkpoint, Photo
from app.services import recon

from .test_checkpoint_review import _task_with_checkpoints


def test_image_records_ignore_comment_count_and_empty_observations(tmp_path):
    path = tmp_path / "images.txt"
    path.write_text(
        "# header\n# format\n# count\n"
        "2 1 0 0 0 0 0 0 1 first photo.jpg\n\n"
        "8 1 0 0 0 0 0 0 1 second.jpg\n12 34 -1\n",
        encoding="utf-8",
    )
    assert recon.parse_images(path) == {2: "first photo.jpg", 8: "second.jpg"}


def test_empty_geometry_gets_no_connectivity_points():
    score, checks = recon.score_report(ratio=0, components=[], mean_error=0)
    assert score == 1
    assert [check["points"] for check in checks] == [0, 0, 0]


@pytest.fixture
def real_checkpoint(client, admin_headers, monkeypatch):
    task, (checkpoint,) = _task_with_checkpoints(client, admin_headers, ["真实解算路径"])
    with SessionLocal() as db:
        for index in range(13):
            db.add(Photo(task_id=task["id"], checkpoint_id=checkpoint["id"],
                         original_filename=f"original-{index}.jpg", stored_path=f"unused/{index}.jpg",
                         sha256=f"{checkpoint['id']}-{index}", size_bytes=10, status="ok"))
        db.commit()
    monkeypatch.setattr(config, "RECON_MODE", "colmap")

    # One missing source must not disturb the generated -> original names.
    originals = config.DATA_DIR / "unused"
    originals.mkdir(exist_ok=True)
    for index in range(1, 13):
        (originals / f"{index}.jpg").write_bytes(b"fixture")
    return checkpoint["id"]


def test_binary_model_is_converted_and_filenames_are_mapped(real_checkpoint, monkeypatch):
    stages = []

    def run(command, log, **kwargs):
        stage = command[1]
        stages.append(stage)
        if stage == "mapper":
            sparse = Path(command[command.index("--output_path") + 1])
            assert sparse.is_dir(), "mapper requires an existing output directory"
            model = sparse / "0"
            model.mkdir()
            (model / "images.bin").write_bytes(b"binary fixture")
        if stage == "model_converter":
            model = Path(command[command.index("--input_path") + 1])
            (model / "images.txt").write_text(
                "# header\n" + "".join(f"{i} 1 0 0 0 0 0 0 1 UnknownCamera/{i:06d}.jpg\n\n" for i in range(2, 14)),
                encoding="utf-8",
            )
            (model / "points3D.txt").write_text(
                "".join(f"{i} 0 0 0 255 255 255 1.0 2 0 3 0\n" for i in range(150)),
                encoding="utf-8",
            )
        return 0

    monkeypatch.setattr(recon, "_run_stage", run)
    with SessionLocal() as db:
        report = recon.solve_now(db, db.get(Checkpoint, real_checkpoint))
    assert stages == ["feature_extractor", "exhaustive_matcher", "mapper", "model_converter"]
    assert report["mock"] is False
    assert report["score"] == 100
    assert report["registered"] == report["images"] == 12
    assert report["unregistered_images"] == []
    assert report["skipped_images"] == ["original-0.jpg"]
    assert report["worst_images"][0]["name"] == "original-1.jpg"


@pytest.mark.parametrize("failed_stage", ["feature_extractor", "exhaustive_matcher", "mapper"])
def test_command_failure_is_unscored_and_stops_pipeline(real_checkpoint, monkeypatch, failed_stage):
    stages = []

    def run(command, log, **kwargs):
        stages.append(command[1])
        return 1 if command[1] == failed_stage else 0

    monkeypatch.setattr(recon, "_run_stage", run)
    recon.SolveQueue()._run_one(real_checkpoint)
    with SessionLocal() as db:
        checkpoint = db.get(Checkpoint, real_checkpoint)
        report = checkpoint.solve_report
        assert checkpoint.solve_status == recon.SOLVE_FAILED
        assert checkpoint.solve_stage == "failed"
        assert failed_stage in checkpoint.solve_error
    assert stages[-1] == failed_stage
    assert report["score"] is None
    assert report["can_reconstruct"] is None
    assert report["verdict"] == "error"
    assert report["unregistered_images"] == []
    assert "本次错误不能用于判断照片质量" in report["suggestions"][0]["text"]


def test_converter_failure_cannot_become_a_photo_score(tmp_path, monkeypatch):
    model = tmp_path / "0"
    model.mkdir()
    (model / "images.bin").write_bytes(b"fixture")
    monkeypatch.setattr(recon, "_run_stage", lambda *args, **kwargs: 1)
    with pytest.raises(RuntimeError, match="model_converter"):
        recon._read_models(tmp_path)


def test_completed_solve_without_geometry_is_a_real_low_score(real_checkpoint, monkeypatch):
    monkeypatch.setattr(recon, "_run_stage", lambda *args, **kwargs: 0)
    recon.SolveQueue()._run_one(real_checkpoint)
    with SessionLocal() as db:
        checkpoint = db.get(Checkpoint, real_checkpoint)
        assert checkpoint.solve_status == recon.SOLVE_DONE
        assert checkpoint.solve_report["score"] == 1
        assert checkpoint.solve_report["verdict"] == "failed"
        assert checkpoint.solve_report["can_reconstruct"] is False
        assert len(checkpoint.solve_report["unregistered_images"]) == 12


def test_incomplete_model_is_not_scored(tmp_path):
    model = tmp_path / "0"
    model.mkdir()
    (model / "images.txt").write_text("1 1 0 0 0 0 0 0 1 a.jpg\n\n", encoding="utf-8")
    with pytest.raises(RuntimeError, match="points3D.txt"):
        recon._read_models(tmp_path)


def test_failure_report_preserves_runtime_error(tmp_path):
    report = recon._failure_report(["a.jpg"], time.time(), ["GPU unavailable"], tmp_path)
    assert report["score"] is None
    assert report["note"] == "GPU unavailable"
