"""End-to-end API tests: admin sets things up -> volunteer uploads -> progress
statistics -> training dispatch.
"""

from __future__ import annotations

import time
import io
import pytest

from app import config

from .conftest import jpeg_bytes, make_textured_image, register_volunteer, seed_legacy_files


def test_health(client):
    assert client.get("/api/health").json()["ok"] is True


def test_requires_login(client):
    assert client.get("/api/admin/overview").status_code == 401
    assert client.get("/api/volunteer/board").status_code == 401


def test_wrong_admin_password(client):
    response = client.post("/api/auth/admin/login", json={"password": "nope"})
    assert response.status_code == 401


def test_checkpoint_room_size_roundtrip(client, admin_headers):
    """Room dimensions must survive create/patch/read — the frontend uses them
    to suggest a photo count.
    """
    task = client.post(
        "/api/admin/tasks", json={"name": "尺寸测试楼"}, headers=admin_headers
    ).json()

    created = client.post(
        f"/api/admin/tasks/{task['id']}/checkpoints",
        json={
            "name": "教室 201",
            "shot_count": 65,
            "length_m": 8,
            "width_m": 6,
            "room_height_m": 3.5,
        },
        headers=admin_headers,
    )
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["shot_count"] == 65
    assert (body["length_m"], body["width_m"], body["room_height_m"]) == (8.0, 6.0, 3.5)

    # Changing one field must not drop the others (patch uses setattr)
    patched = client.patch(
        f"/api/admin/checkpoints/{body['id']}",
        json={"shot_count": 200, "room_height_m": 4.0},
        headers=admin_headers,
    )
    assert patched.status_code == 200, patched.text
    after = patched.json()
    assert after["shot_count"] == 200
    assert after["room_height_m"] == 4.0
    assert after["length_m"] == 8.0
    assert after["width_m"] == 6.0

    # Leaving the dimensions empty must be fine too (they are only for the estimate)
    plain = client.post(
        f"/api/admin/tasks/{task['id']}/checkpoints",
        json={"name": "没量的走廊", "shot_count": 6},
        headers=admin_headers,
    )
    assert plain.status_code == 201
    assert plain.json()["length_m"] is None

    detail = client.get(f"/api/admin/tasks/{task['id']}", headers=admin_headers).json()
    assert next(cp for cp in detail["checkpoints"] if cp["id"] == body["id"])["shot_count"] == 200
    names = [cp["name"] for cp in detail["checkpoints"]]
    assert "教室 201" in names and "没量的走廊" in names


def test_training_run_lifecycle(client, admin_headers):
    task = client.post(
        "/api/admin/tasks", json={"name": "训练测试楼"}, headers=admin_headers
    ).json()
    checkpoint = client.post(
        f"/api/admin/tasks/{task['id']}/checkpoints",
        json={"name": "一楼大厅", "shot_count": 1},
        headers=admin_headers,
    ).json()

    join = client.post(
        "/api/auth/volunteer/register",
        json={"username": f"训练同学{task['id']}", "password": "shared"},
    ).json()
    headers = {"Authorization": f"Bearer {join['token']}"}

    rows = seed_legacy_files(headers, checkpoint["id"],
                             [("hall.jpg", jpeg_bytes(make_textured_image(3000, 2000, seed=21)), "image/jpeg")])
    assert len(rows) == 1

    # A task with no photos must be refused
    empty = client.post(
        "/api/admin/tasks", json={"name": "空任务"}, headers=admin_headers
    ).json()
    blocked = client.post(
        "/api/admin/training", json={"task_id": empty["id"]}, headers=admin_headers
    )
    assert blocked.status_code == 400

    # Normal launch (mock mode finishes in a few seconds)
    started = client.post(
        "/api/admin/training", json={"task_id": task["id"]}, headers=admin_headers
    )
    assert started.status_code == 201, started.text
    run_id = started.json()["id"]
    assert started.json()["status"] in ("queued", "running")

    deadline = time.time() + 40
    status = None
    while time.time() < deadline:
        detail = client.get(f"/api/admin/training/{run_id}", headers=admin_headers).json()
        status = detail["status"]
        if status in ("succeeded", "failed", "cancelled"):
            break
        time.sleep(0.5)

    assert status == "succeeded", f"训练没有成功结束，最后状态 {status}"
    detail = client.get(f"/api/admin/training/{run_id}", headers=admin_headers).json()
    assert detail["progress"] == 100.0
    assert detail["photo_count"] == 1
    assert detail["output_path"]

    log = client.get(f"/api/admin/training/{run_id}/log", headers=admin_headers).json()
    assert log["lines"], "训练应该产生日志"


def test_upload_size_limit(client, admin_headers, monkeypatch):
    """An oversized file must be stopped *during* the write, not after it has
    filled the disk.
    """
    from app import storage
    from fastapi import HTTPException
    folder = "size-limit-test"
    with pytest.raises(HTTPException) as exc:
        storage.save_stream(io.BytesIO(b"x" * (2 * 1024 * 1024)), folder=folder,
                            filename="large.jpg", max_bytes=1024 * 1024)
    assert exc.value.status_code == 413
    assert not list((config.UPLOAD_DIR / folder).iterdir())


def test_login_lockout_after_repeated_failures(client):
    """Password-only admin clients retain their per-source failure limit."""
    codes = [
        client.post("/api/auth/admin/login", json={"password": "definitely-wrong"}).status_code
        for _ in range(config.LOGIN_MAX_FAILURES + 2)
    ]
    assert 429 in codes, f"连续输错密码没有被限流：{codes}"

    # Even the correct password is refused while locked out
    locked = client.post("/api/auth/admin/login", json={"password": "admin001"})
    assert locked.status_code == 429
    assert "Retry-After" in locked.headers


def test_volunteer_lockout_isolated_on_shared_network(client, monkeypatch):
    monkeypatch.setattr(config, "LOGIN_MAX_FAILURES", 2)
    path = "/api/auth/volunteer/login"
    for name in ("Login A", "Login B"):
        register_volunteer(client, username=name)

    def login(name, password):
        return client.post(path, json={"username": name, "password": password}).status_code

    assert login("Login A", "wrong") == 401
    assert login("Login B", "test-password") == 200
    assert login(" Login A ", "wrong") == 401
    assert login("Login A", "test-password") == 429
    assert login("Login B", "test-password") == 200
    assert client.post("/api/auth/admin/login", json={"admin_id": 1, "password": "admin001"}).status_code == 200
    assert login("Login A", "test-password") == 429


def test_numbered_admin_lockout_isolated_from_other_accounts(client, monkeypatch):
    monkeypatch.setattr(config, "LOGIN_MAX_FAILURES", 1)
    path = "/api/auth/admin/login"
    assert client.post(path, json={"admin_id": 1, "password": "wrong"}).status_code == 401
    assert client.post(path, json={"admin_id": 2, "password": "admin002"}).status_code == 200
    assert client.post(path, json={"password": "admin001"}).status_code == 429
    assert client.post(path, json={"password": "admin002"}).status_code == 200
    assert client.post(path, json={"admin_id": 1, "password": "admin001"}).status_code == 429


def test_volunteer_lockout_expires_and_success_resets_own_count(client, monkeypatch):
    from app.routers import auth

    now = 100.0
    monkeypatch.setattr(auth, "monotonic", lambda: now)
    monkeypatch.setattr(config, "LOGIN_MAX_FAILURES", 2)
    monkeypatch.setattr(config, "LOGIN_LOCKOUT_SECONDS", 30)
    register_volunteer(client, username="Cooldown")

    def login(password):
        return client.post("/api/auth/volunteer/login", json={"username": "Cooldown", "password": password})

    assert login("wrong").status_code == 401
    assert login("test-password").status_code == 200
    assert login("wrong").status_code == 401
    now += 10
    assert login("wrong").status_code == 401
    locked = login("test-password")
    assert locked.status_code == 429 and locked.headers["Retry-After"] == "20"
    now += 20
    assert login("test-password").status_code == 200


def test_unidentified_logins_do_not_lock_registered_users(client, monkeypatch):
    monkeypatch.setattr(config, "LOGIN_MAX_FAILURES", 1)
    register_volunteer(client, username="Known")
    unknown = {"username": "Unregistered", "password": "wrong"}
    assert client.post("/api/auth/volunteer/login", json=unknown).status_code == 401
    assert client.post("/api/auth/volunteer/login", json=unknown).status_code == 429
    assert client.post("/api/auth/admin/login", json={"password": "wrong"}).status_code == 401
    assert client.post("/api/auth/admin/login", json={"password": "admin001"}).status_code == 429

    valid = {"username": "Known", "password": "test-password"}
    assert client.post("/api/auth/volunteer/login", json=valid).status_code == 200
    assert client.post("/api/auth/admin/login", json={"admin_id": 1, "password": "admin001"}).status_code == 200
