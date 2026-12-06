"""Durable source clips and all-frame extraction for checkpoint capture."""
import hashlib
import logging
import shutil
import sqlite3
import subprocess
import threading
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

from PIL import Image
from fastapi import HTTPException
from sqlalchemy import insert, select, update
from starlette.datastructures import UploadFile

from .. import config, storage
from ..database import SessionLocal
from ..models import Photo, SourceVideo

VIDEO_EXTENSIONS = {".mp4", ".mov", ".m4v", ".3gp", ".3g2", ".mkv", ".webm", ".avi"}
log = logging.getLogger(__name__)


def save_source(upload: UploadFile, folder: str):
    name = Path(upload.filename or "").name
    ext = Path(name).suffix.lower()
    header = upload.file.read(32)
    upload.file.seek(0)
    valid = (header[4:8] in (b"ftyp", b"moov", b"mdat", b"wide", b"free")
             or header.startswith(b"\x1a\x45\xdf\xa3")
             or (header.startswith(b"RIFF") and header[8:12] == b"AVI "))
    if ext not in VIDEO_EXTENSIONS or not valid:
        raise HTTPException(415, f"{name}：请选择 MP4、MOV、M4V、3GP、3G2、MKV、WebM 或 AVI 视频")
    return storage.save_stream(upload.file, folder=folder, filename=f"{uuid4().hex}{ext}",
                               allowed_extensions=VIDEO_EXTENSIONS)


def describe(clip, session):
    return dict(id=clip.id, original_filename=clip.original_filename, size_bytes=clip.size_bytes,
                status=clip.status, replaced_by_id=clip.replaced_by_id, frame_count=clip.frame_count, error=clip.error,
                url=f"/api/media/video/{clip.id}?token={session.token}")


def decode(source: Path, directory: Path, on_progress):
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise ValueError("未找到 FFmpeg，请配置后重试")
    with subprocess.Popen(
        [ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin", "-xerror",
         "-progress", "pipe:1", "-stats_period", "2",
         "-protocol_whitelist", "file", "-format_whitelist", "mov,matroska,webm,avi",
         "-i", str(source), "-map", "0:V:0", "-fps_mode", "passthrough",
         "-c:v", "mjpeg", "-q:v", "2", "-f", "image2", str(directory / "%09d.jpg")],
        stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True,
    ) as process:
        try:
            for line in process.stdout:
                key, _, value = line.strip().partition("=")
                if key == "frame" and value.isdecimal():
                    on_progress(int(value))
        except BaseException:
            process.kill()
            raise
        exit_code = process.wait()
    if exit_code or not (directory / "000000001.jpg").exists():
        raise ValueError("视频无法完整解码，请检查原视频或重新录制")


def prepare(clip_id: int):
    with SessionLocal() as db:
        clip = db.get(SourceVideo, clip_id)
        source = storage.resolve(clip.stored_path)
        final = source.with_name(source.stem + "-frames")

        def on_progress(count):
            with SessionLocal.begin() as progress:
                progress.execute(update(SourceVideo).where(SourceVideo.id == clip_id).values(frame_count=count))

        # A crash after the rename leaves a complete set ready to register.
        if not final.exists():
            with TemporaryDirectory(prefix=".decode-", dir=source.parent) as staging:
                stage = Path(staging)
                decode(source, stage, on_progress)
                for index, image in enumerate(sorted(stage.glob("*.jpg")), start=1):
                    # Record provenance in a JPEG comment without changing pixels. This preserves
                    # repeated frames under the historical (task_id, sha256) unique constraint.
                    comment = f"source={source.stem}; frame={index}".encode("ascii")
                    original = image.read_bytes()
                    image.write_bytes(original[:2] + b"\xff\xfe" + (len(comment) + 2).to_bytes(2, "big")
                                      + comment + original[2:])
                stage.rename(final)

        rows = []
        for index, image in enumerate(sorted(final.glob("*.jpg")), start=1):
            with Image.open(image) as header:
                width, height = header.size
            with image.open("rb") as stream:
                digest = hashlib.file_digest(stream, "sha256").hexdigest()
            rows.append(dict(source_video_id=clip.id, frame_index=index, width=width, height=height,
                             task_id=clip.task_id, checkpoint_id=clip.checkpoint_id,
                             volunteer_id=clip.volunteer_id, nickname=clip.nickname,
                             original_filename=f"{Path(clip.original_filename).stem[:200]}_frame_{image.name}",
                             stored_path=(Path(clip.stored_path).parent / final.name / image.name).as_posix(),
                             sha256=digest, size_bytes=image.stat().st_size, status="ok"))
        if not rows:
            raise ValueError("抽帧目录为空")
        db.execute(insert(Photo), rows)
        clip.frame_count = len(rows)
        clip.status = "ready"
        clip.error = None
        db.commit()


class ExtractionQueue:
    def __init__(self):
        self.stop = threading.Event()
        self.wake = threading.Event()
        self.thread = None

    def start(self):
        self.stop.clear()
        self.thread = threading.Thread(target=self.run, daemon=True, name="video-extraction")
        self.thread.start()

    def shutdown(self):
        self.stop.set()
        self.wake.set()
        if self.thread:
            self.thread.join()

    def run(self):
        # A separate SQLite lock elects one decoder across server processes.
        # The OS releases it after a crash without holding a write lock on app data.
        with closing(sqlite3.connect(config.DATA_DIR / "video-worker.lock", timeout=0)) as lease:
            while not self.stop.is_set():
                try:
                    lease.execute("BEGIN EXCLUSIVE")
                    break
                except sqlite3.OperationalError:
                    self.stop.wait(2)
            if self.stop.is_set():
                return
            with SessionLocal.begin() as db:
                db.execute(update(SourceVideo).where(SourceVideo.status == "processing").values(status="queued"))
            self.consume()

    def consume(self):
        while not self.stop.is_set():
            self.wake.clear()
            try:
                with SessionLocal.begin() as db:
                    clip_id = db.scalar(select(SourceVideo.id).where(SourceVideo.status == "queued")
                                        .order_by(SourceVideo.id).limit(1))
                    if clip_id and not db.execute(update(SourceVideo).where(
                        SourceVideo.id == clip_id, SourceVideo.status == "queued"
                    ).values(status="processing", frame_count=0)).rowcount:
                        continue
                if clip_id is None:
                    self.wake.wait(2)
                    continue
                try:
                    prepare(clip_id)
                except Exception as exc:
                    log.exception("Failed to extract video %s", clip_id)
                    with SessionLocal.begin() as db:
                        db.execute(update(SourceVideo).where(SourceVideo.id == clip_id).values(
                            status="failed", frame_count=0, error=str(exc)[:1000]))
            except Exception:
                log.exception("Cannot read or update video queue")
                self.wake.wait(2)


queue = ExtractionQueue()
