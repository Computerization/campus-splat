"""Database engine and sessions. SQLite to start, with column types kept generic
so it can move to PostgreSQL later.
"""

from __future__ import annotations

from collections.abc import Iterator

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from . import config


class Base(DeclarativeBase):
    pass


engine = create_engine(
    f"sqlite:///{config.DB_PATH}",
    # FastAPI's thread pool reuses connections across threads
    connect_args={"check_same_thread": False},
    pool_pre_ping=True,
)


@event.listens_for(engine, "connect")
def _sqlite_pragmas(dbapi_connection, _record) -> None:
    """WAL + busy_timeout, so several volunteers uploading at once don't hit
    "database is locked".
    """
    cursor = dbapi_connection.cursor()
    try:
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA synchronous=NORMAL")
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA busy_timeout=15000")
    finally:
        cursor.close()


SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db() -> Iterator[Session]:
    """FastAPI dependency: one session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# Columns added after the first release. SQLite's ALTER TABLE ADD COLUMN is fast
# and doesn't lock the table, which is enough here; move to Alembic once we need
# to change types or add indexes.
_ADDED_COLUMNS: dict[str, dict[str, str]] = {
    "source_videos": {"replaced_by_id": "INTEGER"},
    "auth_sessions": {"admin_id": "INTEGER", "volunteer_id": "INTEGER"},
    "tasks": {
        # Which fixed administrator owns the task (001-003)
        "owner_admin_id": "INTEGER DEFAULT 1",
        # ASCII folder under data/uploads/ (set when the row is created)
        "folder": "VARCHAR(80)",
    },
    "photos": {"volunteer_id": "INTEGER", "assignment_id": "INTEGER",
               "source_video_id": "INTEGER REFERENCES source_videos(id) ON DELETE SET NULL", "frame_index": "INTEGER"},
    "checkpoints": {
        "length_m": "FLOAT",
        "width_m": "FLOAT",
        "room_height_m": "FLOAT",
        # ASCII folder under data/uploads/ (set when the row is created)
        "folder": "VARCHAR(80)",
        # Per-checkpoint workflow: a volunteer holds one checkpoint at a time
        "claimed_by": "INTEGER",
        "claimed_at": "DATETIME",
        "review_status": "VARCHAR(16) DEFAULT 'pending'",
        "review_note": "TEXT",
        "reviewed_by": "INTEGER",
        "reviewed_at": "DATETIME",
        "submitted_at": "DATETIME",
        "attempt": "INTEGER DEFAULT 0",
        # 试解算 (trial reconstruction) — services/recon.py
        "solve_status": "VARCHAR(16) DEFAULT 'none'",
        "solve_report": "JSON",
        "solve_error": "TEXT",
        "solve_progress": "INTEGER DEFAULT 0",
        "solve_stage": "VARCHAR(16)",
        "solve_eta_s": "INTEGER",
        "solve_started_at": "DATETIME",
        "solve_finished_at": "DATETIME",
    },
    # The graded pipeline (docs/training-pipeline.md) turned a "job" into a run
    # with blocks, artifacts and a reuse pointer.
    "training_runs": {
        "scope_kind": "VARCHAR(16) DEFAULT 'indoor'",
        "block_total": "INTEGER DEFAULT 0",
        "block_done": "INTEGER DEFAULT 0",
        "artifacts": "JSON",
        "reuse_run_id": "INTEGER",
    },
}


def init_db() -> None:
    from . import models  # noqa: F401  imported to register the metadata

    config.ensure_dirs()
    Base.metadata.create_all(bind=engine)
    _add_missing_columns()
    _seed_admin_accounts()
    # Old password-only / task-code sessions have no account identity.
    from sqlalchemy import text
    with engine.begin() as conn:
        conn.execute(text("DELETE FROM auth_sessions WHERE admin_id IS NULL AND volunteer_id IS NULL"))
        conn.execute(text("UPDATE tasks SET owner_admin_id=1 WHERE owner_admin_id IS NULL"))
        # Before video uploads existed every volunteer upload was a photo.
        # Preserve an established mode even after photos are removed or retaken.
        conn.execute(text("""
            INSERT OR IGNORE INTO checkpoint_upload_modes (checkpoint_id, volunteer_id, kind)
            SELECT DISTINCT p.checkpoint_id, p.volunteer_id, 'photo' FROM photos p
            JOIN volunteer_accounts v ON v.id = p.volunteer_id
            WHERE p.checkpoint_id IS NOT NULL AND p.source_video_id IS NULL
        """))


def _seed_admin_accounts() -> None:
    """Give the fixed administrators their starting password.

    `config.ADMIN_PASSWORDS` is only the seed: once a row exists, the hash in the
    database is the truth, so an admin who changes their password keeps it across
    restarts.
    """
    from sqlalchemy import select

    from .models import AdminAccount
    from .services.passwords import hash_password

    with SessionLocal() as db:
        existing = set(db.scalars(select(AdminAccount.id)))
        added = [
            AdminAccount(id=admin_id, password_hash=hash_password(password))
            for admin_id, password in sorted(config.ADMIN_PASSWORDS.items())
            if admin_id not in existing
        ]
        if added:
            db.add_all(added)
            db.commit()


def _add_missing_columns() -> None:
    from sqlalchemy import text

    with engine.begin() as conn:
        for table, columns in _ADDED_COLUMNS.items():
            rows = conn.execute(text(f"PRAGMA table_info({table})")).fetchall()
            if not rows:
                continue  # table doesn't exist yet; create_all already added them
            existing = {row[1] for row in rows}
            for name, ddl in columns.items():
                if name in existing:
                    continue
                try:
                    # Another worker may have added it already when running with
                    # multiple processes; a savepoint keeps that from aborting
                    # the whole transaction.
                    with conn.begin_nested():
                        conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}"))
                except Exception:
                    continue
