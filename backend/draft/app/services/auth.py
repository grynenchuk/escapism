import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.core import security
from app.core.config import get_settings
from app.core.errors import AppError, Conflict, Forbidden, Invalid
from app.core.text import slugify
from app.domain.enums import UserStatus
from app.domain.permissions import Role
from app.models import LegalConsent, Profile, User, UserRole, UserSession, UserToken
from app.repositories.users import UserRepository
from app.services import audit, jobs, media
from app.services.settings import get_config

LEGAL_VERSION = "2026-11-03"
TOKEN_LIFETIME = {"verify_email": timedelta(days=3), "reset_password": timedelta(hours=1)}
# Writing "last seen" on every request would be wasteful.
TOUCH_INTERVAL = timedelta(minutes=10)


class BadCredentials(AppError):
    status, code = 401, "bad_credentials"


def unique_profile_slug(db: Session, alias: str) -> str:
    repo, base = UserRepository(db), slugify(alias, "avtor")
    slug, n = base, 2
    while repo.slug_taken(slug):
        slug, n = f"{base}-{n}", n + 1
    return slug


def _create_user(db: Session, email: str, alias: str, **fields) -> User:
    alias = alias.strip()[:60] or "Читач"
    user = User(id=uuid.uuid4(), email=email.strip(), **fields)
    user.profile = Profile(alias=alias, slug=unique_profile_slug(db, alias))
    user.role_rows = [UserRole(role=Role.READER)]
    db.add(user)
    db.flush()
    for document in ("terms", "privacy"):
        db.add(LegalConsent(user_id=user.id, document=document, version=LEGAL_VERSION))
    return user


def start_session(db: Session, user: User, user_agent: str) -> str:
    """Returns the cookie value. Only its digest is stored."""
    if user.status != UserStatus.ACTIVE:
        raise Forbidden("Обліковий запис призупинено. Напиши нам, якщо вважаєш це помилкою.", "suspended")
    token, now = security.new_token(), datetime.now(UTC)
    expires = now + timedelta(days=get_settings().session_days)
    db.add(
        UserSession(
            user_id=user.id,
            token_hash=security.hash_token(token),
            user_agent=user_agent[:300],
            expires_at=expires,
        )
    )
    user.last_seen_at = now
    return token


def resolve_session(db: Session, token: str) -> UserSession | None:
    repo = UserRepository(db)
    session = repo.session_by_hash(security.hash_token(token))
    if session is None or session.user.status != UserStatus.ACTIVE:
        return None
    if datetime.now(UTC) - session.last_seen_at > TOUCH_INTERVAL:
        repo.touch(session)
        db.commit()
    return session


def _send_link(db: Session, user: User, purpose: str) -> None:
    """The link is created by the worker, so the secret is never stored in the job."""
    jobs.enqueue(db, "email_link", {"user": str(user.id), "purpose": purpose}, uuid.uuid4().hex)


def issue_token(db: Session, user_id: uuid.UUID, purpose: str) -> str:
    token = security.new_token()
    db.add(
        UserToken(
            token_hash=security.hash_token(token),
            user_id=user_id,
            purpose=purpose,
            expires_at=datetime.now(UTC) + TOKEN_LIFETIME[purpose],
        )
    )
    return token


def register(db: Session, email: str, password: str, alias: str, user_agent: str) -> tuple[User, str]:
    if not get_config(db).registration_open:
        raise Forbidden("Реєстрацію тимчасово закрито.", "registration_closed")
    if UserRepository(db).by_email(email):
        raise Conflict("Ця адреса вже зареєстрована. Увійди або віднови пароль.", "email_taken")
    user = _create_user(db, email, alias, password_hash=security.hash_password(password))
    _send_link(db, user, "verify_email")
    token = start_session(db, user, user_agent)
    db.commit()
    return user, token


def login(db: Session, email: str, password: str, user_agent: str) -> tuple[User, str]:
    user = UserRepository(db).by_email(email)
    if not security.verify_password(password, user.password_hash if user else None) or user is None:
        raise BadCredentials("Неправильна адреса або пароль.")
    token = start_session(db, user, user_agent)
    db.commit()
    return user, token


def login_google(db: Session, sub: str, email: str, name: str, user_agent: str) -> tuple[User, str]:
    """`email` must already be verified by Google."""
    repo = UserRepository(db)
    user = repo.by_google_sub(sub)
    if user is None:
        user = repo.by_email(email)
        if user is None:
            if not get_config(db).registration_open:
                raise Forbidden("Реєстрацію тимчасово закрито.", "registration_closed")
            user = _create_user(db, email, name)
        elif user.email_verified_at is None:
            # Someone registered this address without proving they own it. The owner is here now, so the
            # unproven password and its sessions are dropped.
            user.password_hash = None
            repo.delete_sessions(user.id)
        user.google_sub = sub
        user.email_verified_at = user.email_verified_at or datetime.now(UTC)
    token = start_session(db, user, user_agent)
    db.commit()
    return user, token


def logout(db: Session, session: UserSession) -> None:
    db.delete(session)
    db.commit()


def end_session(db: Session, user: User, session_id: uuid.UUID) -> None:
    session = db.get(UserSession, session_id)
    if session and session.user_id == user.id:
        db.delete(session)
        db.commit()


def request_password_reset(db: Session, email: str) -> None:
    """Says nothing about whether the account exists."""
    user = UserRepository(db).by_email(email)
    if user and user.status == UserStatus.ACTIVE:
        _send_link(db, user, "reset_password")
        db.commit()


def request_verification(db: Session, user: User) -> None:
    if user.email_verified_at is None:
        _send_link(db, user, "verify_email")
        db.commit()


def _redeem(db: Session, token: str, purpose: str) -> User:
    user_id = UserRepository(db).take_token(security.hash_token(token), purpose)
    if user_id is None:
        raise Invalid("Посилання недійсне або застаріло. Замов нове.", "bad_token")
    return db.get_one(User, user_id)


def verify_email(db: Session, token: str) -> None:
    _redeem(db, token, "verify_email").email_verified_at = datetime.now(UTC)
    db.commit()


def reset_password(db: Session, token: str, password: str) -> None:
    user = _redeem(db, token, "reset_password")
    user.password_hash = security.hash_password(password)
    user.email_verified_at = user.email_verified_at or datetime.now(UTC)
    UserRepository(db).delete_sessions(user.id)
    db.commit()


def change_password(db: Session, session: UserSession, current: str, new: str) -> None:
    user = session.user
    if user.password_hash and not security.verify_password(current, user.password_hash):
        raise Invalid("Поточний пароль неправильний.", "bad_password")
    user.password_hash = security.hash_password(new)
    UserRepository(db).delete_sessions(user.id, keep=session.id)
    db.commit()


def delete_account(db: Session, user: User, confirmation: str) -> None:
    """Removes the account and everything it owns, as the legacy site does. Audit entries stay."""
    if confirmation.strip().lower() != user.email.lower():
        raise Invalid("Адреса не збігається.", "bad_confirmation")
    if (
        Role.SUPER_ADMINISTRATOR in user.roles
        and UserRepository(db).count_with_role("super_administrator") == 1
    ):
        raise Conflict("Це єдиний головний адміністратор. Спершу передай роль іншій людині.")
    audit.record(db, user, "user.delete_self", "user", user.id, user.profile.alias)
    media.forget_files_of(db, user.id)
    db.delete(user)
    db.commit()
