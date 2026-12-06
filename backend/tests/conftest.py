"""Global pytest setup.

Important: the data directory has to point at a temp folder *before* `app` is
imported, otherwise tests would write into the repo's data/.
"""

from __future__ import annotations

import io
import os
import secrets
import sys
import tempfile
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

TMP_DATA = Path(tempfile.mkdtemp(prefix="threedgs-test-"))
os.environ["THREEDGS_DATA_DIR"] = str(TMP_DATA)
os.environ["THREEDGS_UPLOAD_DIR"] = str(TMP_DATA / "uploads")
os.environ["THREEDGS_ADMIN_PASSWORD"] = "test-password"
os.environ["THREEDGS_TRAINING_MODE"] = "mock"
os.environ["THREEDGS_MOCK_STEP_SECONDS"] = "0.01"
# In production the quality check runs in a background worker
# (services/quality_jobs.py) and the phone polls for the verdict. Tests use the
# inline path so a finished upload is a finished check; the asynchronous path
# has its own tests in test_quality_jobs.py.
os.environ["THREEDGS_QUALITY_INLINE"] = "1"
# 试解算 (services/recon.py) needs COLMAP and minutes of CPU. Tests use the mock
# report, so the review page, the score and the suggestions are still covered.
os.environ["THREEDGS_RECON_MODE"] = "mock"

import numpy as np  # noqa: E402
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image, ImageFilter  # noqa: E402

from app.main import app  # noqa: E402


def make_textured_image(
    width: int = 3000,
    height: int = 2000,
    *,
    seed: int = 0,
    blur_radius: float = 0.0,
    scale: float = 1.0,
) -> Image.Image:
    """Make a textured image for testing the sharpness / brightness checks."""
    rng = np.random.default_rng(seed)
    noise = rng.integers(40, 216, size=(height, width), dtype=np.uint8)
    if scale != 1.0:
        noise = np.clip(noise.astype(np.float32) * scale, 0, 255).astype(np.uint8)
    image = Image.fromarray(noise, mode="L").convert("RGB")
    if blur_radius > 0:
        image = image.filter(ImageFilter.GaussianBlur(radius=blur_radius))
    return image


def png_bytes(image: Image.Image) -> bytes:
    import io

    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def jpeg_bytes(image: Image.Image, quality: int = 95) -> bytes:
    import io

    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", quality=quality)
    return buffer.getvalue()


@pytest.fixture(scope="session")
def client():
    # The `with` block triggers lifespan (create tables, start the dispatcher)
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(autouse=True)
def isolated_login_limiter():
    from app.routers.auth import _failures
    _failures.clear()
    yield
    _failures.clear()


@pytest.fixture(scope="session")
def admin_headers(client: TestClient) -> dict:
    response = client.post("/api/auth/admin/login", json={"password": "admin001", "admin_id": 1})
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['token']}"}


def admin_login(client, admin_id: int) -> dict:
    """Sign in as one of the three fixed administrators (001/002/003)."""
    response = client.post(
        "/api/auth/admin/login",
        json={"password": f"admin{admin_id:03d}", "admin_id": admin_id},
    )
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['token']}"}


# ---------------------------------------------------------------- volunteer flow
#
# Volunteers are accounts of their own (username + password) and claim a task
# before submitting photos as one batch. These two helpers are what the tests use
# to get photos into the database, so they mirror the real client flow.


def register_volunteer(client, *, username: str | None = None) -> dict:
    """Register a volunteer account; returns its Authorization headers."""
    name = username or f"测试同学{secrets.token_hex(3)}"
    response = client.post(
        "/api/auth/volunteer/register",
        json={"username": name, "password": "test-password"},
    )
    assert response.status_code == 201, response.text
    return {"Authorization": f"Bearer {response.json()['token']}"}


def seed_legacy_files(headers, checkpoint_id, files, assignment_id=None):
    """Populate historical image rows directly for migration and training tests."""
    from fastapi import UploadFile
    from app.database import SessionLocal
    from app.models import AuthSession, Checkpoint, Photo, Task
    from app.services.ingest import ingest_upload, dispatch_quality
    from app.services.quality_jobs import result_from_photo

    with SessionLocal() as db:
        session = db.get(AuthSession, headers["Authorization"].split()[1])
        checkpoint = db.get(Checkpoint, checkpoint_id)
        photos = []
        for name, content, _ in files:
            result = ingest_upload(db, task=db.get(Task, checkpoint.task_id), checkpoint=checkpoint,
                                   session=session, upload=UploadFile(file=io.BytesIO(content), filename=name),
                                   assignment_id=assignment_id, commit=False)
            if not result.photo_id:
                raise ValueError(result.error)
            photos.append(db.get(Photo, result.photo_id))
        db.commit()
        for photo in photos:
            dispatch_quality(db, photo)
        return [result_from_photo(p).model_dump(mode="json") for p in photos]


def submit_photos(client, task_id, headers, *, per_checkpoint, seed=0, size=(2000, 1500)):
    """Seed a pre-video assignment and its images for compatibility tests."""
    from app.database import SessionLocal
    from app.models import TaskAssignment, utcnow

    claim = client.post(f"/api/volunteer/tasks/{task_id}/claim", headers=headers)
    assert claim.status_code == 200, claim.text
    assignment = claim.json()
    results = []
    index = 0
    for cp_id, count in per_checkpoint.items():
        files = []
        for _ in range(count):
            index += 1
            files.append((f"IMG_{seed + index}.jpg",
                          jpeg_bytes(make_textured_image(*size, seed=seed + index), quality=80), "image/jpeg"))
        results.extend(seed_legacy_files(headers, cp_id, files, assignment["id"]))
    with SessionLocal.begin() as db:
        row = db.get(TaskAssignment, assignment["id"])
        row.status = "submitted"
        row.submitted_at = row.updated_at = utcnow()
    return {"assignment": {**assignment, "status": "submitted"}, "results": results}
