"""Authentication endpoints."""

from __future__ import annotations

import hmac
import math
import threading
from time import monotonic

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select, delete
from sqlalchemy.exc import IntegrityError
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session as OrmSession

from .. import config
from ..database import get_db
from ..models import AdminAccount, AuthSession, Task, VolunteerAccount, TaskAssignment, utcnow
from ..schemas import AdminLoginIn, SessionOut, VolunteerJoinIn
from ..security import create_session, current_session, require_admin, require_volunteer
from ..services.passwords import hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])

# ---------------------------------------------------------------- rate limiting
#
# Identified accounts have independent limits, including on a shared campus IP.
# An in-memory counter is sufficient for this single-process deployment.
_failures: dict[str, list[float]] = {}
_failures_lock = threading.Lock()


def _client_key(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _prune_locked(now: float) -> None:
    window = config.LOGIN_LOCKOUT_SECONDS
    for key in list(_failures):
        kept = [ts for ts in _failures[key] if now - ts < window]
        if kept:
            _failures[key] = kept
        else:
            del _failures[key]


def _check_login_limit(key: str, *, success: bool | None = None, resolved_key: str | None = None) -> None:
    """Check before an expensive password hash, or atomically apply its outcome.

    Password-only admin clients identify their account only after verification.
    Both their source limit and the resolved account limit must allow the login.
    """
    with _failures_lock:
        now = monotonic()
        _prune_locked(now)
        keys = (key, resolved_key) if resolved_key is not None else (key,)
        for candidate in keys:
            recent = _failures.get(candidate, [])
            if recent and len(recent) >= config.LOGIN_MAX_FAILURES:
                retry_after = math.ceil(recent[0] + config.LOGIN_LOCKOUT_SECONDS - now)
                raise HTTPException(
                    status.HTTP_429_TOO_MANY_REQUESTS,
                    f"密码错误次数过多，请 {retry_after} 秒后再试",
                    headers={"Retry-After": str(retry_after)},
                )
        if success is False:
            _failures.setdefault(key, []).append(now)
        elif success:
            for candidate in keys:
                _failures.pop(candidate, None)


def _to_out(session: AuthSession, task_name: str | None = None) -> SessionOut:
    return SessionOut(
        token=session.token,
        role=session.role,
        nickname=session.nickname,
        task_id=session.task_id,
        task_name=task_name,
        admin_id=session.admin_id,
        volunteer_id=f"{session.volunteer_id - 1:05d}" if session.volunteer_id else None,
    )


def _verify_admin(db: OrmSession, admin_id: int | None, password: str) -> int | None:
    """Which administrator is this login for?

    The login page sends the number the admin picked; without it (old clients,
    the test suite) any account whose password matches wins. Every candidate is
    checked either way, so the time taken does not leak which number exists.
    """
    stored = {row.id: row.password_hash for row in db.scalars(select(AdminAccount))}
    candidates = [admin_id] if admin_id else list(config.ADMIN_IDS)
    matched: int | None = None
    for candidate in candidates:
        if verify_password(password, stored.get(candidate)):
            matched = candidate
    return matched


@router.post("/admin/login", response_model=SessionOut)
def admin_login(
    payload: AdminLoginIn,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> SessionOut:
    key = f"admin:{payload.admin_id}" if payload.admin_id is not None else f"admin-legacy:{_client_key(request)}"
    _check_login_limit(key)
    admin_id = _verify_admin(db, payload.admin_id, payload.password)
    resolved_key = f"admin:{admin_id}" if payload.admin_id is None and admin_id is not None else None
    _check_login_limit(key, success=admin_id is not None, resolved_key=resolved_key)
    if admin_id is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "管理员编号或密码不正确")
    session = create_session(db, role="admin", nickname=f"管理员 {admin_id:03d}", admin_id=admin_id)
    return _to_out(session)


class AdminPasswordChange(BaseModel):
    current_password: str = Field(min_length=1)
    password: str = Field(min_length=8, max_length=128)


@router.patch('/admin/password')
def change_admin_password(
    payload: AdminPasswordChange,
    session: AuthSession = Depends(require_admin),
    db: OrmSession = Depends(get_db),
):
    """An administrator changes their own password (System 页).

    Forgot it? Reset it on the server with scripts/reset_admin_password.py — no
    administrator may change another one's password.
    """
    account = db.get(AdminAccount, session.admin_id)
    if account is None or not verify_password(payload.current_password, account.password_hash):
        raise HTTPException(status.HTTP_403_FORBIDDEN, '当前密码不正确')
    if payload.password == payload.current_password:
        raise HTTPException(400, '新密码不能与当前密码相同')
    account.password_hash = hash_password(payload.password)
    account.updated_at = utcnow()
    db.commit()
    return {'admin_id': session.admin_id, 'ok': True}


@router.post("/volunteer/join", response_model=SessionOut)
def volunteer_join(payload: VolunteerJoinIn, db: OrmSession = Depends(get_db)) -> SessionOut:
    raise HTTPException(410, "请注册独立志愿者账号，再使用用户名和密码登录")


class VolunteerCredentials(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)

    @field_validator('username')
    @classmethod
    def normalize_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError('请输入真实姓名')
        return value


class PasswordChange(BaseModel):
    current_password: str
    password: str = Field(min_length=1, max_length=128)


@router.post('/volunteer/register', response_model=SessionOut, status_code=201)
def register_volunteer(payload: VolunteerCredentials, db: OrmSession = Depends(get_db)):
    account = VolunteerAccount(username=payload.username, active_username=payload.username, password=payload.password)
    db.add(account)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, '用户名已存在，请使用未被占用的真实姓名')
    return _to_out(create_session(db, role='volunteer', nickname=account.username, volunteer_id=account.id))


@router.post('/volunteer/login', response_model=SessionOut)
def login_volunteer(payload: VolunteerCredentials, request: Request, db: OrmSession = Depends(get_db)):
    account = db.execute(select(VolunteerAccount).where(VolunteerAccount.active_username == payload.username)).scalar_one_or_none()
    # Unknown names share a separate source limit so they cannot create an
    # unbounded collection of counters or consume a registered account's quota.
    key = f"volunteer:{account.id}" if account is not None else f"volunteer-unknown:{_client_key(request)}"
    valid = account is not None and hmac.compare_digest(account.password.encode(), payload.password.encode())
    _check_login_limit(key, success=valid)
    if not valid:
        raise HTTPException(401, '用户名或密码不正确')
    return _to_out(create_session(db, role='volunteer', nickname=account.username, volunteer_id=account.id))


@router.patch('/volunteer/password')
def change_password(payload: PasswordChange, session: AuthSession = Depends(require_volunteer), db: OrmSession = Depends(get_db)):
    account = db.get(VolunteerAccount, session.volunteer_id)
    if not hmac.compare_digest(account.password.encode(), payload.current_password.encode()):
        raise HTTPException(400, '当前密码不正确')
    account.password = payload.password
    db.execute(delete(AuthSession).where(AuthSession.volunteer_id == account.id, AuthSession.token != session.token))
    db.commit()
    return {'ok': True}


def archive_account(db: OrmSession, account: VolunteerAccount):
    account.active = False
    account.active_username = None
    account.archived_at = utcnow()
    db.execute(delete(AuthSession).where(AuthSession.volunteer_id == account.id))
    # Pending submissions remain reviewable; unfinished assignments release their slots.
    for assignment in db.scalars(select(TaskAssignment).where(TaskAssignment.volunteer_id == account.id, TaskAssignment.status == 'in_progress')):
        assignment.status = 'account_archived'
    db.commit()


@router.delete('/volunteer/account')
def archive_own_account(session: AuthSession = Depends(require_volunteer), db: OrmSession = Depends(get_db)):
    archive_account(db, db.get(VolunteerAccount, session.volunteer_id))
    return {'ok': True}


@router.get("/me", response_model=SessionOut)
def me(
    session: AuthSession = Depends(current_session),
    db: OrmSession = Depends(get_db),
) -> SessionOut:
    task_name = None
    if session.task_id:
        task = db.get(Task, session.task_id)
        task_name = task.name if task else None
    return _to_out(session, task_name)


@router.post("/logout")
def logout(
    session: AuthSession = Depends(current_session),
    db: OrmSession = Depends(get_db),
) -> dict:
    db.delete(session)
    db.commit()
    return {"ok": True}
