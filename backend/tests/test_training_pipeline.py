"""End-to-end tests of the graded reconstruction pipeline.

The mock mode walks the *whole* flow of docs/training-pipeline.md — planning,
one SfM model per scope, splitting it into per-room blocks, training each block,
merging them, exporting transforms.json — so the orchestration, the block
bookkeeping and the admin endpoints are all covered without COLMAP or a GPU.
"""

from __future__ import annotations

import json
import time
from pathlib import Path

import numpy as np
import pytest

from app import config
from app.database import SessionLocal
from app.models import Photo, TrainingBlock
from app.services import splat
from app.services.training import build_block_plan, normalize_params

from .conftest import jpeg_bytes, make_textured_image


def _create_task_with_photos(
    client, admin_headers, *, name, checkpoint_names, photos_each, kind="indoor"
):
    task = client.post(
        "/api/admin/tasks", json={"name": name, "kind": kind}, headers=admin_headers
    ).json()
    checkpoints = [
        client.post(
            f"/api/admin/tasks/{task['id']}/checkpoints",
            json={"name": cp_name, "shot_count": 1},
            headers=admin_headers,
        ).json()
        for cp_name in checkpoint_names
    ]

    # Exercise the training consumer independently of video decoding and review.
    import hashlib
    from app.models import Checkpoint
    with SessionLocal.begin() as db:
        for checkpoint in checkpoints:
            db.get(Checkpoint, checkpoint["id"]).review_status = "approved"
            for index in range(photos_each):
                seed = checkpoint["id"] * 100 + index
                image = jpeg_bytes(make_textured_image(80, 60, seed=seed))
                path = Path("uploads") / str(task["id"]) / f"p{seed}.jpg"
                dest = config.DATA_DIR / path
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(image)
                db.add(Photo(task_id=task["id"], checkpoint_id=checkpoint["id"],
                             original_filename=path.name, stored_path=path.as_posix(),
                             sha256=hashlib.sha256(image).hexdigest(), size_bytes=len(image),
                             width=80, height=60, status="ok"))
    return task, checkpoints


def _wait_for_run(client, admin_headers, run_id: int, timeout: float = 90.0) -> dict:
    deadline = time.time() + timeout
    detail = {}
    while time.time() < deadline:
        detail = client.get(f"/api/admin/training/{run_id}", headers=admin_headers).json()
        if detail["status"] in ("succeeded", "failed", "cancelled"):
            return detail
        time.sleep(0.3)
    raise AssertionError(f"训练没有在 {timeout}s 内结束，最后状态 {detail.get('status')}")


def test_preflight_and_parameter_validation(client, admin_headers):
    task, _checkpoints = _create_task_with_photos(
        client,
        admin_headers,
        name=f"预检楼 {time.time()}",
        checkpoint_names=["3F 走廊", "3F 实验室 302"],
        photos_each=3,
    )

    response = client.get(
        f"/api/admin/training/preflight?task_id={task['id']}&block_max_photos=20",
        headers=admin_headers,
    )
    assert response.status_code == 200, response.text
    preflight = response.json()
    assert preflight["photo_count"] == 6
    # One block per checkpoint below the limit (splitting is unit tested)
    assert len(preflight["blocks"]) == 2
    assert preflight["blocks"][0]["part_total"] == 1
    assert preflight["blocks"][0]["photo_count"] == 3
    assert preflight["gaussian_budget"] > 0
    assert preflight["warnings"], "室内无 GPS 应当给出提示"

    # Out-of-range parameters are rejected before anything is queued
    bad = client.post(
        "/api/admin/training",
        json={"task_id": task["id"], "params": {"iterations": 10}},
        headers=admin_headers,
    )
    assert bad.status_code == 422, bad.text

    # A task without photos cannot be trained
    empty = client.post(
        "/api/admin/tasks", json={"name": f"空任务 {time.time()}"}, headers=admin_headers
    ).json()
    blocked = client.post(
        "/api/admin/training", json={"task_id": empty["id"]}, headers=admin_headers
    )
    assert blocked.status_code == 400

    # A run must name a task (a global run cannot be split into blocks)
    assert (
        client.post("/api/admin/training", json={}, headers=admin_headers).status_code == 400
    )


def test_graded_pipeline_produces_merged_splat_and_transforms(client, admin_headers):
    task, _checkpoints = _create_task_with_photos(
        client,
        admin_headers,
        name=f"分级重建楼 {time.time()}",
        checkpoint_names=["走廊", "实验室"],
        photos_each=3,
    )

    started = client.post(
        "/api/admin/training",
        json={
            "task_id": task["id"],
            "name": "分级重建测试",
            "params": {"iterations": 1000},
        },
        headers=admin_headers,
    )
    assert started.status_code == 201, started.text
    run = started.json()
    assert run["status"] in ("queued", "running")
    assert run["block_total"] == 2, run
    assert len(run["blocks"]) == 2
    assert run["scope_kind"] == "indoor"
    assert run["params"]["iterations"] == 1000

    detail = _wait_for_run(client, admin_headers, run["id"])
    assert detail["status"] == "succeeded", detail.get("message")
    assert detail["progress"] == 100.0
    assert detail["block_done"] == 2
    assert [block["status"] for block in detail["blocks"]] == ["succeeded"] * 2
    assert all(block["photo_count"] > 0 for block in detail["blocks"])
    assert all(block["metrics"]["gaussians"] > 0 for block in detail["blocks"])
    assert detail["photo_count"] == 6

    kinds = {artifact["kind"] for artifact in detail["artifacts"]}
    assert {"ply", "transform", "manifest"} <= kinds
    merged = next(a for a in detail["artifacts"] if a.get("merged"))
    assert merged["gaussians"] > 0

    output = Path(config.DATA_DIR) / detail["output_path"]
    assert (output / "merged.ply").exists()
    assert (output / "manifest.json").exists()
    assert (output / "gps.txt").exists()
    # One COLMAP model for the whole scope is what makes merging free
    assert (output / "sparse_txt" / "images.txt").exists()

    transforms = json.loads((output / "transforms.json").read_text(encoding="utf-8"))
    assert transforms["shared_poses"] is True
    assert transforms["coordinate_system"] == "colmap_world"
    assert transforms["alignment"]["applied"] is False
    assert len(transforms["blocks"]) == 2
    assert all(len(block["transform"]) == 4 for block in transforms["blocks"])
    assert all(len(block["camera_center"]) == 3 for block in transforms["blocks"])
    assert transforms["merged"]["ply"] == "merged.ply"

    # Every block got its own log
    for block in detail["blocks"]:
        log = client.get(
            f"/api/admin/training/blocks/{block['id']}/log", headers=admin_headers
        ).json()
        assert log["lines"], f"{block['name']} 应该有块日志"

    # The preview lists the merged cloud first, then every block
    preview = client.get(f"/api/admin/training/{run['id']}/preview", headers=admin_headers).json()
    assert len(preview["scenes"]) == 3
    assert preview["scenes"][0]["merged"] is True
    assert preview["scenes"][0]["gaussians"] > 0
    # Read back from transforms.json, not from the task kind
    assert preview["coordinate_system"] == "colmap_world"

    streamed = client.get(preview["scenes"][0]["url"])
    assert streamed.status_code == 200, streamed.text
    assert streamed.content[:3] == b"ply"
    # The path must end in .ply: the WebGL loader picks its parser from the
    # suffix, so a query string after the extension breaks loading
    assert preview["scenes"][0]["url"].split("?")[0].endswith(".ply")
    assert all(scene["url"].split("?")[0].endswith(".ply") for scene in preview["scenes"])

    # Only point clouds this run registered can be streamed
    assert (
        client.get(
            f"/api/admin/training/{run['id']}/artifacts/../../../app.db",
            headers=admin_headers,
        ).status_code
        == 404
    )
    assert (
        client.get(
            f"/api/admin/training/{run['id']}/artifacts/nope.ply",
            headers=admin_headers,
        ).status_code
        == 404
    )

    listed = client.get("/api/admin/training?limit=5", headers=admin_headers).json()
    assert any(item["id"] == run["id"] for item in listed)


def test_failed_block_can_be_retried_reusing_the_poses(client, admin_headers):
    task, checkpoints = _create_task_with_photos(
        client,
        admin_headers,
        name=f"重试楼 {time.time()}",
        checkpoint_names=["大厅"],
        photos_each=2,
    )

    started = client.post(
        "/api/admin/training",
        json={"task_id": task["id"], "params": {"iterations": 1000}},
        headers=admin_headers,
    )
    run = started.json()
    detail = _wait_for_run(client, admin_headers, run["id"])
    assert detail["status"] == "succeeded", detail.get("message")
    block = detail["blocks"][0]

    # A successful block must not be re-queued by accident
    assert (
        client.post(
            f"/api/admin/training/blocks/{block['id']}/retry", headers=admin_headers
        ).status_code
        == 400
    )

    # Pretend this block failed (the mock pipeline never does)
    with SessionLocal() as db:
        row = db.get(TrainingBlock, block["id"])
        row.status = "failed"
        row.message = "测试用：伪造失败"
        db.commit()

    retried = client.post(
        f"/api/admin/training/blocks/{block['id']}/retry", headers=admin_headers
    )
    assert retried.status_code == 201, retried.text
    new_run = retried.json()
    assert new_run["block_total"] == 1
    assert new_run["reuse_run_id"] == run["id"]
    assert new_run["blocks"][0]["checkpoint_id"] == checkpoints[0]["id"]

    finished = _wait_for_run(client, admin_headers, new_run["id"])
    assert finished["status"] == "succeeded", finished.get("message")
    assert finished["blocks"][0]["status"] == "succeeded"

    # The retry reused the original run's poses instead of solving them again
    output = Path(config.DATA_DIR) / finished["output_path"]
    assert (output / "sparse_txt" / "images.txt").exists()
    transforms = json.loads((output / "transforms.json").read_text(encoding="utf-8"))
    assert transforms["sfm"]["source"] == "reused"


def test_cancel_run_marks_blocks(client, admin_headers):
    task, _checkpoints = _create_task_with_photos(
        client,
        admin_headers,
        name=f"取消楼 {time.time()}",
        checkpoint_names=["走廊"],
        photos_each=2,
    )
    started = client.post(
        "/api/admin/training", json={"task_id": task["id"]}, headers=admin_headers
    ).json()

    cancelled = client.post(
        f"/api/admin/training/{started['id']}/cancel", headers=admin_headers
    )
    assert cancelled.status_code == 200
    body = cancelled.json()
    assert body["status"] == "cancelled"
    assert all(block["status"] == "cancelled" for block in body["blocks"])


def test_manual_placement_is_saved_against_another_run(client, admin_headers):
    """The indoor → outdoor step of the docs cannot be automated (two SfM
    solves, no shared features), so the admin places one run's clouds by hand
    against another run's coordinate system and the result lands in
    transforms.json."""
    indoor_task, _ = _create_task_with_photos(
        client,
        admin_headers,
        name=f"室内摆放楼 {time.time()}",
        checkpoint_names=["3F 走廊"],
        photos_each=2,
    )
    outdoor_task, _ = _create_task_with_photos(
        client,
        admin_headers,
        name=f"室外基准楼 {time.time()}",
        checkpoint_names=["外立面"],
        photos_each=2,
        kind="outdoor",
    )

    indoor_start = client.post(
        "/api/admin/training", json={"task_id": indoor_task["id"]}, headers=admin_headers
    ).json()
    outdoor_start = client.post(
        "/api/admin/training", json={"task_id": outdoor_task["id"]}, headers=admin_headers
    ).json()
    indoor = _wait_for_run(client, admin_headers, indoor_start["id"])
    outdoor = _wait_for_run(client, admin_headers, outdoor_start["id"])
    assert indoor["status"] == "succeeded", indoor.get("message")
    assert outdoor["status"] == "succeeded", outdoor.get("message")

    # On its own, every scene starts at the identity placement
    alone = client.get(f"/api/admin/training/{indoor['id']}/preview", headers=admin_headers).json()
    assert len(alone["scenes"]) == 2  # merged + one block
    assert all(not scene["is_reference"] for scene in alone["scenes"])
    assert all(scene["transform_source"] == "identity" for scene in alone["scenes"])
    assert alone["scenes"][0]["placement"]["scale"] == 1.0
    assert len(alone["scenes"][0]["transform"]) == 4

    # Stack the outdoor run on top of it
    stacked = client.get(
        f"/api/admin/training/{indoor['id']}/preview?with_runs={outdoor['id']}",
        headers=admin_headers,
    ).json()
    assert len(stacked["scenes"]) == 4
    reference = [scene for scene in stacked["scenes"] if scene["is_reference"]]
    assert len(reference) == 2
    assert all(scene["run_id"] == outdoor["id"] for scene in reference)
    assert all(scene["key"].startswith(f"{outdoor['id']}:") for scene in reference)
    target = next(scene for scene in reference if scene["block_key"])
    assert len(target["placement"]["pivot"]) == 3

    # Every scene the editor can show must exist, with a size the UI can display
    assert all(scene["size_bytes"] > 0 for scene in stacked["scenes"])
    assert all(scene["gaussians"] > 0 for scene in stacked["scenes"])

    # Place that cloud, and move this run's own merged cloud as well
    response = client.put(
        f"/api/admin/training/{indoor['id']}/transforms",
        json={
            "placements": [
                {
                    "key": target["block_key"],
                    "run_id": outdoor["id"],
                    "offset": [12.0, 1.5, -3.0],
                    "yaw": 0.5,
                    "scale": 1.25,
                },
                {"key": "merged", "offset": [0.0, 2.0, 0.0]},
            ]
        },
        headers=admin_headers,
    )
    assert response.status_code == 200, response.text
    assert response.json()["saved"] == 2

    after = client.get(
        f"/api/admin/training/{indoor['id']}/preview?with_runs={outdoor['id']}",
        headers=admin_headers,
    ).json()
    moved = next(scene for scene in after["scenes"] if scene["key"] == target["key"])
    assert moved["transform_source"] == "manual"
    assert moved["placement"]["offset"] == [12.0, 1.5, -3.0]
    assert moved["placement"]["yaw"] == pytest.approx(0.5)
    assert moved["placement"]["scale"] == pytest.approx(1.25)
    assert moved["transform"] == pytest.approx(
        np.array(splat.matrix_for_placement(moved["placement"]))
    )
    own_merged = next(
        scene for scene in after["scenes"] if scene["merged"] and not scene["is_reference"]
    )
    assert own_merged["placement"]["offset"] == [0.0, 2.0, 0.0]

    # Everything landed in transforms.json
    output = Path(config.DATA_DIR) / indoor["output_path"]
    data = json.loads((output / "transforms.json").read_text(encoding="utf-8"))
    assert len(data["placements"]) == 1
    entry = data["placements"][0]
    assert entry["run_id"] == outdoor["id"]
    assert entry["key"] == target["block_key"]
    assert entry["transform_source"] == "manual"
    assert len(entry["transform"]) == 4
    assert data["alignment"]["manual_placements"] == 2
    assert data["updated_at"]

    # Hostile or nonsense input is refused
    assert (
        client.put(
            f"/api/admin/training/{indoor['id']}/transforms",
            json={"placements": [{"key": "b999", "offset": [0, 0, 0]}]},
            headers=admin_headers,
        ).status_code
        == 400
    )
    assert (
        client.put(
            f"/api/admin/training/{indoor['id']}/transforms",
            json={"placements": [{"key": "merged", "run_id": 999_999, "offset": [0, 0, 0]}]},
            headers=admin_headers,
        ).status_code
        == 400
    )
    assert (
        client.put(
            f"/api/admin/training/{indoor['id']}/transforms",
            json={"placements": [{"key": "merged", "offset": [0, 0]}]},
            headers=admin_headers,
        ).status_code
        == 422
    )
    assert (
        client.put(
            f"/api/admin/training/{indoor['id']}/transforms",
            json={
                "placements": [
                    {"key": "b999", "run_id": outdoor["id"], "offset": [0, 0, 0]}
                ]
            },
            headers=admin_headers,
        ).status_code
        == 400
    )

    # Repeating a reference run must not list its clouds twice
    duplicated = client.get(
        f"/api/admin/training/{indoor['id']}/preview?with_runs={outdoor['id']},{outdoor['id']}",
        headers=admin_headers,
    ).json()
    assert len(duplicated["scenes"]) == 4

    # An empty save is a no-op and must not touch updated_at
    before = json.loads((output / "transforms.json").read_text(encoding="utf-8"))["updated_at"]
    empty = client.put(
        f"/api/admin/training/{indoor['id']}/transforms",
        json={"placements": []},
        headers=admin_headers,
    )
    assert empty.status_code == 200
    assert empty.json()["saved"] == 0
    after_empty = json.loads((output / "transforms.json").read_text(encoding="utf-8"))["updated_at"]
    assert after_empty == before

    # Absurdly large payloads are rejected up front
    flood = client.put(
        f"/api/admin/training/{indoor['id']}/transforms",
        json={"placements": [{"key": "merged"}] * 201},
        headers=admin_headers,
    )
    assert flood.status_code == 422


def _photo(photo_id: int, checkpoint_id: int | None) -> Photo:    return Photo(
        id=photo_id,
        task_id=1,
        checkpoint_id=checkpoint_id,
        original_filename=f"{photo_id}.jpg",
        stored_path=f"uploads/{photo_id}.jpg",
        sha256=f"{photo_id:064d}",
        status="ok",
    )


def test_block_plan_splits_oversized_checkpoints():
    """A checkpoint beyond the limit becomes several blocks (docs: 200-600
    photos per room is the safe range, and one block is one 3DGS run)."""
    rows = [(_photo(index, 1), "3F 走廊") for index in range(1, 46)]
    rows.append((_photo(100, None), None))

    blocks = build_block_plan(rows, 20)

    assert [len(block.photos) for block in blocks] == [20, 20, 5, 1]
    assert [block.key for block in blocks] == ["b000", "b001", "b002", "b003"]
    assert blocks[0].name == "3F 走廊（1/3）"
    assert blocks[2].part_total == 3
    # Photos that were never assigned to a checkpoint still get trained
    assert blocks[3].checkpoint_id is None
    assert "未分配" in blocks[3].name
    # No photo is ever trained twice or dropped
    trained = [photo.id for block in blocks for photo in block.photos]
    assert sorted(trained) == sorted(photo.id for photo, _ in rows)


def test_block_plan_keeps_small_checkpoints_whole():
    rows = [(_photo(1, 5), "302"), (_photo(2, 5), "302"), (_photo(3, 6), "303")]
    blocks = build_block_plan(rows, 600)
    assert [block.name for block in blocks] == ["302", "303"]
    assert all(block.part_total == 1 for block in blocks)


def test_joint_training_shares_one_scene_per_room_and_limits_unassigned_photos():
    rows = [(_photo(i, 1), "Room A") for i in range(26)]
    rows += [(_photo(i, 2), "Room B") for i in range(26, 58)]
    rows += [(_photo(i, None), None) for i in range(58, 84)]
    blocks = build_block_plan(rows, 20, joint_checkpoint=True)
    assert [(b.checkpoint_id, len(b.photos)) for b in blocks] == [(1, 26), (2, 32), (None, 20), (None, 6)]
    assert [p.id for b in blocks for p in b.photos] == list(range(84))


def test_overlapping_checkpoints_share_a_single_training_model(client, admin_headers):
    task, _ = _create_task_with_photos(client, admin_headers, name=f"双路线 {time.time()}",
                                       checkpoint_names=["路线A", "路线B"], photos_each=3)
    with SessionLocal() as db:
        photos = db.query(Photo).filter_by(task_id=task["id"]).order_by(Photo.id).all()
        for index, photo in enumerate(photos):
            photo.original_filename = f"walk_frame_{index:09}.jpg"
        db.commit()
    params = {"joint_task": True, "toolchain": "gsplat", "gsplat_strategy": "mcmc", "video_frame_limit": 2}
    pre = client.get("/api/admin/training/preflight", headers=admin_headers,
                     params={"task_id": task["id"], **params}).json()
    assert pre["available_photo_count"] == 6
    assert pre["photo_count"] == 4
    assert [b["photo_count"] for b in pre["blocks"]] == [4]
    response = client.post("/api/admin/training", headers=admin_headers, json={"task_id": task["id"], "params": params})
    run = _wait_for_run(client, admin_headers, response.json()["id"])
    assert run["status"] == "succeeded"
    manifest = json.loads((config.DATA_DIR / run["output_path"] / "manifest.json").read_text(encoding="utf-8"))
    coverage = manifest["blocks"][0]["sfm"]["checkpoint_coverage"]
    assert list(coverage.values()) == [{"input": 2, "registered": 2}] * 2
    assert run["params"]["gsplat_strategy"] == "mcmc"


def test_joint_pose_reuse_matches_registered_still_usable_photo_ids(client, admin_headers):
    task, _ = _create_task_with_photos(client, admin_headers, name=f"联合建模 {time.time()}",
                                       checkpoint_names=["机房"], photos_each=4)
    url = "/api/admin/training"
    response = client.post(url, headers=admin_headers, json={"task_id": task["id"]})
    source = _wait_for_run(client, admin_headers, response.json()["id"])
    output = config.DATA_DIR / source["output_path"]
    photos = json.loads((output.parent / "plan.json").read_text(encoding="utf-8"))["photos"]
    # Frame 1 lacks a pose; frame 2 fails a later quality review.
    splat.write_mock_colmap_model(output / "sparse_txt", [
        (photos[i]["file"], (float(i), 0., 0.)) for i in (0, 2, 3)
    ])
    with SessionLocal() as db:
        db.get(Photo, photos[2]["id"]).status = "rejected"
        db.commit()
    request = {"task_id": task["id"], "reuse_run_id": source["id"], "joint_checkpoint": True}
    preflight = client.get(f"{url}/preflight", params=request, headers=admin_headers).json()
    assert preflight["photo_count"] == 2 and len(preflight["blocks"]) == 1
    assert source["id"] in [s["id"] for s in preflight["pose_sources"]]
    other_task = client.post("/api/admin/tasks", json={"name": f"其他楼 {time.time()}"}, headers=admin_headers).json()
    wrong_source = client.post(url, json={"task_id": other_task["id"], "reuse_run_id": source["id"]}, headers=admin_headers)
    assert wrong_source.status_code == 400
    response = client.post(url, headers=admin_headers, json={
        "task_id": task["id"], "reuse_run_id": source["id"], "params": {"joint_checkpoint": True}
    })
    assert response.status_code == 201, response.text
    result = _wait_for_run(client, admin_headers, response.json()["id"])
    assert result["status"] == "succeeded", result["message"]
    new_output = config.DATA_DIR / result["output_path"]
    new_plan = json.loads((new_output.parent / "plan.json").read_text(encoding="utf-8"))
    assert [(p["id"], p["file"]) for p in new_plan["photos"]] == [(photos[i]["id"], photos[i]["file"]) for i in (0, 3)]
    assert splat.camera_centers(new_output / "blocks/b000/sparse")[Path(photos[3]["file"]).name] == [3., 0., 0.]


    with SessionLocal() as db:
        db.get(Photo, photos[3]["id"]).duplicate_of = photos[0]["id"]
        db.commit()
    request.update(use_source_registered=True, toolchain="ooobrush", video_frame_limit=1)
    check = client.get(f"{url}/preflight", params=request, headers=admin_headers)
    assert check.status_code == 200, check.text
    assert check.json()["photo_count"] == 3
    response = client.post(url, headers=admin_headers, json={
        "task_id": task["id"], "reuse_run_id": source["id"],
        "params": {"use_source_registered": True, "joint_checkpoint": True, "toolchain": "ooobrush"}
    })
    assert response.status_code == 201, response.text
    explicit = _wait_for_run(client, admin_headers, response.json()["id"])
    assert explicit["status"] == "succeeded", explicit["message"]
    output = config.DATA_DIR / explicit["output_path"]
    included = json.loads((output.parent / "plan.json").read_text(encoding="utf-8"))["photos"]
    assert [(p["id"], p["file"]) for p in included] == [(photos[i]["id"], photos[i]["file"]) for i in (0, 2, 3)]
    with SessionLocal() as db:
        failed = db.get(TrainingBlock, explicit["blocks"][0]["id"])
        failed.status = "failed"
        db.commit()
    retried = client.post(f"{url}/blocks/{explicit['blocks'][0]['id']}/retry", headers=admin_headers)
    assert retried.status_code == 201, retried.text
    retry = _wait_for_run(client, admin_headers, retried.json()["id"])
    assert retry["status"] == "succeeded", retry["message"]
    assert retry["reuse_run_id"] == source["id"]
    assert retry["blocks"][0]["photo_count"] == 3


def test_normalize_params_merges_defaults_and_drops_unknown_keys():
    merged = normalize_params({"iterations": 5000, "toolchain": "gsplat", "nonsense": 1})
    assert merged["iterations"] == 5000
    assert merged["toolchain"] == "gsplat"
    assert "nonsense" not in merged
    assert merged["block_max_photos"] == config.TRAINING_DEFAULTS["block_max_photos"]


@pytest.mark.parametrize("after_queue", [False, True], ids=["before-planning", "after-queue"])
def test_exact_source_fails_on_missing_record_and_original(client, admin_headers, monkeypatch, after_queue):
    from app.services.training import manager

    task, _ = _create_task_with_photos(client, admin_headers, name=f"Exact source {time.time()}",
                                       checkpoint_names=["A"], photos_each=3)
    url = "/api/admin/training"
    response = client.post(url, headers=admin_headers, json={"task_id": task["id"]})
    source = _wait_for_run(client, admin_headers, response.json()["id"])
    photos = json.loads((config.DATA_DIR / source["output_path"]).parent.joinpath("plan.json").read_text(
        encoding="utf-8"))["photos"]
    assert len(photos) == 3
    def remove_inputs():
        with SessionLocal() as db:
            db.delete(db.get(Photo, photos[0]["id"]))
            (config.DATA_DIR / db.get(Photo, photos[1]["id"]).stored_path).unlink()
            db.commit()

    request = {"task_id": task["id"], "reuse_run_id": source["id"]}
    params = {"use_source_registered": True}
    if after_queue:
        launch = manager._launch
        def launch_after_deletion(run_id):
            remove_inputs()
            launch(run_id)
        monkeypatch.setattr(manager, "_launch", launch_after_deletion)
        result = client.post(url, headers=admin_headers, json={**request, "params": params})
        assert result.status_code == 201, result.text
        run = _wait_for_run(client, admin_headers, result.json()["id"])
        assert run["status"] == "failed" and run["started_at"] is None
        messages = [run["message"]]
    else:
        remove_inputs()
        check = client.get(url + "/preflight", headers=admin_headers, params={**request, **params})
        create = client.post(url, headers=admin_headers, json={**request, "params": params})
        assert check.status_code >= 400 and create.status_code == 400
        messages = [check.json()["detail"], create.json()["detail"]]
        ordinary = client.get(url + "/preflight", headers=admin_headers, params=request)
        assert ordinary.status_code == 200
    for message in messages:
        assert "缺少 2 张" in message
        for photo in photos[:2]:
            assert f"#{photo['id']}" in message and photo["file"] in message


def test_review_media_restricts_registration_run_and_authentication(client, admin_headers):
    from app.models import TrainingRun
    from .conftest import register_volunteer

    with SessionLocal() as db:
        runs = [TrainingRun(name=f"Review {i}", status="succeeded") for i in range(2)]
        db.add_all(runs)
        db.flush()
        for run in runs:
            run.output_path = f"training/review-{run.id}/output"
            root = config.DATA_DIR / run.output_path
            (root / "review").mkdir(parents=True)
            (root / "review/motion.mp4").write_bytes(b"test-video-data")
        first, other = runs
        entry = {"kind": "comparison_video", "name": "motion.mp4", "path": "review/motion.mp4"}
        # Even a matching forged DB + disk record cannot address the other run.
        escape = {"kind": "comparison_image", "name": "private.png",
                  "path": f"../../review-{other.id}/output/private.png"}
        (config.DATA_DIR / other.output_path / "private.png").write_bytes(b"cross-run")
        unknown = {"kind": "validation_image", "name": "unknown.jpg", "path": "review/unknown.jpg"}
        entries = [entry, escape]
        first.artifacts = [dict(a, path=f"{first.output_path}/{a['path']}") for a in [*entries, unknown]]
        (config.DATA_DIR / first.output_path / "manifest.json").write_text(json.dumps({"artifacts": entries}))
        db.commit()
        first_id, other_id = first.id, other.id

    base = f"/api/admin/training/{first_id}"
    url = base + "/review-media/motion.mp4"
    assert client.get(url).status_code == 401
    assert client.get(url, headers=register_volunteer(client)).status_code == 403
    token = admin_headers["Authorization"].split()[1]
    media = client.get(url, params={"token": token}, headers={"Range": "bytes=0-3"})
    assert media.status_code == 206 and media.content == b"test"
    assert media.headers["content-type"] == "video/mp4"
    details = client.get(base, headers=admin_headers).json()["artifacts"]
    assert [a.get("review_filename") for a in details] == ["motion.mp4", None, None]
    for missing in ("private.png", "unknown.jpg", "manifest.json"):
        assert client.get(f"{base}/review-media/{missing}", headers=admin_headers).status_code == 404
    assert client.get(f"/api/admin/training/{other_id}/review-media/motion.mp4", headers=admin_headers).status_code == 404

@pytest.mark.parametrize("explicit", [True, False])
def test_production_recipe_freezes_full_frame_plan_and_dispatches_both_stages(client, admin_headers, tmp_path, monkeypatch, explicit):
    from .test_toolchain import rt
    from app.services import toolchain

    task, _ = _create_task_with_photos(client, admin_headers, name=f"Production {time.time()}",
                                       checkpoint_names=["Room"], photos_each=3)
    request = {"task_id": task["id"], "params": {"recipe": "brush_detail", "video_frame_limit": 1,
                                                 "toolchain": "gsplat", "iterations": 2000}}
    if not explicit:
        request.pop("params")
    preflight = client.get("/api/admin/training/preflight", params={"task_id": task["id"]}, headers=admin_headers).json()
    assert (preflight["recipe"], preflight["toolchain"], preflight["base_steps"], preflight["refinement_steps"]) == (
        "brush_detail", "ooobrush", 100000, 10000)
    created = client.post("/api/admin/training", json=request, headers=admin_headers)
    assert created.status_code == 201, created.text
    result = _wait_for_run(client, admin_headers, created.json()["id"])
    assert result["status"] == "succeeded", result["message"]
    work = (config.DATA_DIR / result["output_path"]).parent
    plan = json.loads((work / "plan.json").read_text(encoding="utf-8"))
    assert plan["params"]["video_frame_limit"] == 0 and plan["params"]["iterations"] == 100000
    assert plan["params"]["joint_checkpoint"] and not plan["params"]["joint_task"]
    assert len(plan["photos"]) == 3
    worker = rt.Pipeline(plan, work / "input", tmp_path, mock=False)
    block = worker.blocks[0]
    dense = worker._block_dir(block["key"]) / "dense"
    commands = []
    monkeypatch.setattr(toolchain, "diagnose", lambda *args, **kwargs: [])
    monkeypatch.setattr(toolchain, "template_for", lambda chain: "brush.exe" if chain == "ooobrush" else "gsplat-python.exe trainer.py")
    monkeypatch.setattr(worker, "_run_tool", lambda args, **kwargs: commands.append(args))
    worker._real_block_training(0, block, dense)
    base, detail = commands
    assert base[1].endswith("train_ooobrush.py") and base[base.index("--iterations") + 1] == "100000"
    assert detail[0] == "gsplat-python.exe" and detail[1].endswith("train.py")
    assert detail[detail.index("--steps") + 1] == "10000"
    assert Path(detail[detail.index("--source") + 1]) == dense.parent / "gs_model/ply/point_cloud_99999.ply"
    assert Path(detail[detail.index("--high") + 1]) == dense.parent / "dense_detail"
    assert Path(detail[detail.index("--originals") + 1]) == work / "input"
    final = Path(detail[detail.index("--out") + 1]) / "point_cloud_10000.ply"
    assert worker._find_ply(dense.parent) is None
    final.parent.mkdir(parents=True)
    final.touch()
    assert worker._find_ply(dense.parent) == final


def test_video_id_keeps_identically_named_phone_clips_and_lenses_separate():
    from app.services.training import camera_group, input_photo_name, select_video_keyframes

    photos = [Photo(id=index, source_video_id=clip, frame_index=frame, width=2160, height=3840,
                    original_filename="shared.mov") for index, (clip, frame) in enumerate(
                        [(11, 1), (11, 2), (12, 1), (12, 2), (13, 1)], start=1)]
    assert [camera_group(photo) for photo in photos] == ["Video_11", "Video_11", "Video_12", "Video_12", "Video_13"]
    assert input_photo_name(photos[1], 8) == "Video_11/000000002_000008.jpg"
    rows = [(photo, None) for photo in photos]
    assert select_video_keyframes(rows, 0) == rows
    assert [p.source_video_id for p, _ in select_video_keyframes(rows, 1)] == [11, 12, 13]

def test_video_processing_blocks_training_until_reviewed_frames_are_ready(client, admin_headers):
    from app.models import Checkpoint, SourceVideo

    task, checkpoints = _create_task_with_photos(client, admin_headers, name=f"Video readiness {time.time()}",
                                                  checkpoint_names=["Ready", "Pending"], photos_each=1)
    with SessionLocal.begin() as db:
        clips = []
        for checkpoint in checkpoints:
            clip = SourceVideo(task_id=task["id"], checkpoint_id=checkpoint["id"], original_filename="same.mov",
                               volunteer_id=999, stored_path=f"test/{checkpoint['id']}.mov",
                               sha256="0"*64, size_bytes=1, status="failed")
            db.add(clip)
            db.flush()
            clips.append(clip.id)
        db.get(Checkpoint, checkpoints[1]["id"]).review_status = "submitted"
    base = "/api/admin/training"
    query = {"task_id": task["id"], "recipe": "brush_detail"}
    check = client.get(base + "/preflight", params=query, headers=admin_headers).json()
    assert check["photo_count"] == 1 and "same.mov" in check["input_blocker"]
    response = client.post(base, json={"task_id": task["id"]}, headers=admin_headers)
    assert response.status_code == 400 and "same.mov" in response.json()["detail"]
    with SessionLocal.begin() as db:
        db.get(SourceVideo, clips[0]).status = "ready"
    ready = client.get(base + "/preflight", params=query, headers=admin_headers).json()
    assert ready["photo_count"] == 1 and ready["input_blocker"] is None
