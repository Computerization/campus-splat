"""Large checkpoint uploads and the photo review filter contract."""

import pytest

from app.services import ingest

from .conftest import jpeg_bytes, make_textured_image, register_volunteer, seed_legacy_files
from .test_checkpoint_review import _claim, _task_with_checkpoints


@pytest.fixture(autouse=True)
def defer_quality(monkeypatch):
    monkeypatch.setattr(ingest, "dispatch_quality", lambda db, photo: None)


@pytest.mark.parametrize("count", [21, 1001])
def test_photo_upload_disabled_for_all_batch_sizes(client, admin_headers, count):
    task, (checkpoint,) = _task_with_checkpoints(client, admin_headers, ["大批量照片"])
    headers = register_volunteer(client)
    assert _claim(client, headers, checkpoint["id"]).status_code == 200
    # Exercise real multipart parsing, storage and records without running 1001
    # quality checks: those have their own suite.
    files = [
        ("files", (f"photo-{i}.jpg", jpeg_bytes(make_textured_image(16, 16, seed=i)), "image/jpeg"))
        for i in range(count)
    ]
    response = client.post(
        f"/api/volunteer/checkpoints/{checkpoint['id']}/photos", headers=headers, files=files
    )
    assert response.status_code == 415
    page = client.get("/api/admin/photos", headers=admin_headers,
                      params={"task_id": task["id"], "checkpoint_id": checkpoint["id"]}).json()
    assert page["total"] == 0


def test_review_filters_checkpoint_and_paginates(client, admin_headers):
    task, checkpoints = _task_with_checkpoints(client, admin_headers, ["点位甲", "点位乙"])
    other_task, _ = _task_with_checkpoints(client, admin_headers, ["其他任务点位"])
    for index, checkpoint in enumerate(checkpoints):
        headers = register_volunteer(client)
        assert _claim(client, headers, checkpoint["id"]).status_code == 200
        files = [
            ("files", (f"photo-{i}.jpg", jpeg_bytes(make_textured_image(16, 16, seed=index * 10 + i)), "image/jpeg"))
            for i in range(3)
        ]
        seed_legacy_files(headers, checkpoint["id"], [entry for _, entry in files])

    def photos(**params):
        response = client.get("/api/admin/photos", headers=admin_headers, params=params)
        assert response.status_code == 200, response.text
        return response.json()

    assert photos(task_id=task["id"])["total"] == 6
    for checkpoint in checkpoints:
        params = {"task_id": task["id"], "checkpoint_id": checkpoint["id"], "status": "checking"}
        first = photos(**params, limit=2)
        second = photos(**params, limit=2, offset=2)
        assert first["total"] == second["total"] == 3
        items = first["items"] + second["items"]
        assert len({photo["id"] for photo in items}) == 3
        assert all(photo["checkpoint_id"] == checkpoint["id"] for photo in items)
        assert photos(**params, q="photo-1")["total"] == 1
        assert photos(task_id=other_task["id"], checkpoint_id=checkpoint["id"])["total"] == 0


def test_upload_rejects_non_file_form_values(client, admin_headers):
    _, (checkpoint,) = _task_with_checkpoints(client, admin_headers, ["文件校验"])
    headers = register_volunteer(client)
    assert _claim(client, headers, checkpoint["id"]).status_code == 200
    path = f"/api/volunteer/checkpoints/{checkpoint['id']}/videos"
    assert client.post(path, headers=headers, data={"files": "not a file"}).status_code == 422
    assert client.post(path, headers=headers).status_code == 400
