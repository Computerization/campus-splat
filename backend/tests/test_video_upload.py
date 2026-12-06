"""Source-video handoff, access control and deferred all-frame extraction."""
import hashlib
import shutil
import subprocess
import threading
import time

import pytest
from PIL import Image
from sqlalchemy import select

from app import storage
from app.database import SessionLocal
from app.models import Photo
from app.services import video
from .conftest import register_volunteer
from .test_checkpoint_review import _claim, _task_with_checkpoints


@pytest.fixture(scope="module")
def clips(tmp_path_factory):
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        pytest.skip("FFmpeg is required for this integration test")
    directory = tmp_path_factory.mktemp("clips")
    payloads = []
    for index in range(2):
        path = directory / f"{index}.mp4"
        subprocess.run([ffmpeg, "-v", "error", "-f", "lavfi", "-i", "color=black:s=64x64:r=4",
                        "-frames:v", "4", "-c:v", "mpeg4", "-metadata", f"title=clip {index}", str(path)], check=True)
        payloads.append(("walk.mp4", path.read_bytes(), "video/mp4"))
    return payloads


def wait_for(client, base, headers, state):
    for _ in range(200):
        clips = client.get(base, headers=headers).json()["videos"]
        if clips and all(v["status"] == state for v in clips):
            return clips
        time.sleep(.05)
    pytest.fail(f"clips did not reach {state}: {clips}")


def test_submit_before_extraction_and_keep_every_frame(client, admin_headers, clips, monkeypatch):
    task, (cp,) = _task_with_checkpoints(client, admin_headers, ["视频点位"])
    user = register_volunteer(client)
    base = f"/api/volunteer/checkpoints/{cp['id']}"
    admin = f"/api/admin/checkpoint-reviews/{cp['id']}"
    assert _claim(client, user, cp["id"]).status_code == 200
    assert client.post(base + "/submit", headers=user).status_code == 400
    image = ("snap.jpg", b"image", "image/jpeg")
    for route, file in [("/photos", image), ("/videos", image), ("/videos", ("snap.mp4", b"image", "video/mp4"))]:
        assert client.post(base + route, headers=user, files={"files": file}).status_code == 415
    assert client.post(f"/api/volunteer/tasks/{task['id']}/submit", headers=user,
                       files={"files": image}, data={"manifest": "[]"}).status_code == 415
    gate = threading.Event()
    actual = video.decode
    def blocked_decode(source, directory, on_progress):
        assert gate.wait(20)
        actual(source, directory, on_progress)
    monkeypatch.setattr(video, "decode", blocked_decode)
    try:
        response = client.post(base + "/videos", headers=user, files=[("files", c) for c in clips])
        assert response.status_code == 200, response.text
        originals = response.json()["videos"]
        again = client.post(base + "/videos", headers=user, files={"files": clips[0]}).json()
        assert again["videos"][0]["id"] == originals[0]["id"]
        assert client.post(base + "/submit", headers=user).status_code == 200
        detail = client.get(admin, headers=admin_headers).json()
        assert len(detail["videos"]) == 2 and detail["total_photos"] == 0
        assert client.get(detail["videos"][0]["url"]).content == clips[0][1]
        stranger = register_volunteer(client)
        assert client.get(f"/api/media/video/{originals[0]['id']}", headers=stranger).status_code == 403
        assert client.post(admin + "/review", headers=admin_headers, json={"decision": "approve"}).status_code == 200
    finally:
        gate.set()
    assert [v["frame_count"] for v in wait_for(client, base, user, "ready")] == [4, 4]
    with SessionLocal() as db:
        rows = db.scalars(select(Photo).where(Photo.checkpoint_id == cp["id"]).order_by(Photo.id)).all()
        assert len(rows) == 8 and len({r.sha256 for r in rows}) == 8
        pixels = set()
        for row in rows:
            path = storage.resolve(row.stored_path)
            assert row.status == "ok" and hashlib.sha256(path.read_bytes()).hexdigest() == row.sha256
            with Image.open(path) as frame:
                pixels.add(frame.tobytes())
        assert len(pixels) == 1


def test_retry_keeps_original(client, admin_headers, clips, monkeypatch):
    _, (cp,) = _task_with_checkpoints(client, admin_headers, ["重试"])
    user = register_volunteer(client)
    base = f"/api/volunteer/checkpoints/{cp['id']}"
    assert _claim(client, user, cp["id"]).status_code == 200
    def fail(source, directory, on_progress):
        raise ValueError("decoder unavailable")
    with monkeypatch.context() as patch:
        patch.setattr(video, "decode", fail)
        assert client.post(base + "/videos", headers=user, files={"files": clips[0]}).status_code == 200
        failed, = wait_for(client, base, user, "failed")
        assert failed["error"] and failed["frame_count"] == 0
        assert client.get(failed["url"]).content == clips[0][1]
    retry = f"/api/admin/checkpoint-reviews/{cp['id']}/videos/{failed['id']}/retry"
    assert client.post(retry, headers=admin_headers).status_code == 200
    ready, = wait_for(client, base, user, "ready")
    assert ready["id"] == failed["id"] and ready["frame_count"] == 4
    assert client.post(retry, headers=admin_headers).status_code == 409


def test_failed_clip_can_be_replaced_with_reviewable_retake(client, admin_headers, clips):
    _, (cp,) = _task_with_checkpoints(client, admin_headers, ["补拍"])
    user = register_volunteer(client)
    base = f"/api/volunteer/checkpoints/{cp['id']}"
    assert _claim(client, user, cp["id"]).status_code == 200
    broken = ("broken.mp4", clips[0][1][:32], "video/mp4")
    assert client.post(base + "/videos", headers=user, files={"files": broken}).status_code == 200
    failed, = wait_for(client, base, user, "failed")
    ready = client.post(base + "/videos", headers=user, files={"files": clips[0]}).json()["videos"][0]
    path = f"/api/admin/checkpoint-reviews/{cp['id']}/videos/{failed['id']}/replace/"
    assert client.post(path + str(failed["id"]), headers=admin_headers).status_code == 409
    for _ in range(100):
        candidates = client.get(base, headers=user).json()["videos"]
        if any(v["id"] == ready["id"] and v["status"] == "ready" for v in candidates):
            break
        time.sleep(.05)
    response = client.post(path + str(ready["id"]), headers=admin_headers)
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "replaced" and response.json()["replaced_by_id"] == ready["id"]
    assert client.get(failed["url"]).content == broken[1]


def test_restart_recovers_complete_frame_directory_without_decoding_again(client, admin_headers, clips, monkeypatch):
    from app.models import SourceVideo
    _, (cp,) = _task_with_checkpoints(client, admin_headers, ["恢复"])
    user = register_volunteer(client)
    base = f"/api/volunteer/checkpoints/{cp['id']}"
    assert _claim(client, user, cp["id"]).status_code == 200
    calls = []
    decode = video.decode
    def count_decode(*args):
        calls.append(1)
        return decode(*args)
    def interrupt_publication(model):
        raise RuntimeError("interrupted before frame publication")
    monkeypatch.setattr(video, "decode", count_decode)
    with monkeypatch.context() as patch:
        patch.setattr(video, "insert", interrupt_publication)
        client.post(base + "/videos", headers=user, files={"files": clips[0]})
        failed, = wait_for(client, base, user, "failed")
        with SessionLocal() as db:
            assert not db.scalars(select(Photo.id).where(Photo.source_video_id == failed["id"])).all()
    video.queue.shutdown()
    try:
        with SessionLocal.begin() as db:
            db.get(SourceVideo, failed["id"]).status = "processing"
    finally:
        video.queue.start()
    ready, = wait_for(client, base, user, "ready")
    assert calls == [1] and ready["frame_count"] == 4
    # Legacy still cleanup must leave both the original and its published frames intact.
    cp_detail = client.get(base, headers=user).json()
    task_id = cp_detail["task"]["id"]
    purge = client.post(f"/api/admin/photos/purge?task_id={task_id}", headers=admin_headers)
    assert purge.status_code == 200 and purge.json()["deleted_photos"] == 0
    assert client.get(ready["url"]).content == clips[0][1]
    with SessionLocal() as db:
        rows = db.scalars(select(Photo).where(Photo.source_video_id == ready["id"])).all()
        assert len(rows) == 4 and all(storage.resolve(row.stored_path).exists() for row in rows)
