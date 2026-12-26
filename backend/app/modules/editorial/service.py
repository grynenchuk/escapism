"""The editors' notes and proposed versions.

Nothing is possible without the author's consent (`Profile.editorial_ok`). Notes are read by everyone who
reads the work; a proposal only by the author and the editors, and only the author can apply it.
"""

import uuid
from datetime import UTC, datetime

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, Forbidden, Invalid, NotFound
from app.modules.audit import service as audit
from app.modules.editorial.models import EditorialNote, EditorialProposal, ProposalStatus
from app.modules.editorial.schemas import (
    EditorialNoteIn,
    EditorialNoteOut,
    EditorialOut,
    ProposalIn,
    ProposalOut,
)
from app.modules.publications import service as publications
from app.modules.publications.models import Work, WorkFormat
from app.modules.social.models import NotificationKind
from app.modules.social.notify import notify
from app.modules.users.models import Profile, User
from app.modules.users.permissions import Permission, permissions_of


async def _work(session: AsyncSession, slug: str) -> tuple[Work, bool]:
    """The public work and whether its author lets the editors in."""
    work = await publications.public_work(session, slug)
    if work is None:
        raise NotFound("Твір не знайдено.")
    consent = await session.scalar(select(Profile.editorial_ok).where(Profile.user_id == work.author_id))
    return work, bool(consent)


def _edits(user: User | None, work: Work) -> bool:
    return user is not None and user.id != work.author_id and Permission.WORK_EDIT_ANY in permissions_of(user)


async def _as_editor(session: AsyncSession, user: User, slug: str) -> Work:
    work, consent = await _work(session, slug)
    if not _edits(user, work):
        raise Forbidden("Це можуть лише редактори.", "forbidden")
    if not consent:
        raise Forbidden("Автор не дозволив редакції працювати з текстом.", "not_open")
    return work


async def _pending(session: AsyncSession, work_id: uuid.UUID) -> EditorialProposal | None:
    query = select(EditorialProposal).where(
        EditorialProposal.work_id == work_id, EditorialProposal.status == ProposalStatus.PENDING
    )
    return (await session.scalars(query.execution_options(populate_existing=True))).first()


async def shown(session: AsyncSession, user: User | None, slug: str) -> EditorialOut:
    work, consent = await _work(session, slug)
    is_author = user is not None and user.id == work.author_id
    editor = _edits(user, work)
    notes: list[EditorialNoteOut] = []
    proposal = None
    if consent:
        query = (
            select(EditorialNote)
            .where(EditorialNote.work_id == work.id)
            .order_by(EditorialNote.created_at, EditorialNote.id)
        )
        notes = [EditorialNoteOut.of(row) for row in await session.scalars(query)]
        if (is_author or editor) and (row := await _pending(session, work.id)):
            proposal = ProposalOut.of(row, work.body)
    return EditorialOut(
        open=consent, can_edit=consent and editor, is_author=is_author, notes=notes, proposal=proposal
    )


async def add_note(session: AsyncSession, user: User, slug: str, body: EditorialNoteIn) -> None:
    work = await _as_editor(session, user, slug)
    session.add(EditorialNote(work_id=work.id, editor_id=user.id, quote=body.quote, body=body.body))
    await notify(
        session,
        [work.author_id],
        user.id,
        NotificationKind.EDITORIAL_NOTE,
        group=f"editorial-note:{work.id}",
        subject=work.title,
        link=f"/works/{work.slug}",
    )
    audit.record(session, user, "editorial.note", "work", work.id, work.title)
    await session.commit()


async def remove_note(session: AsyncSession, user: User, note_id: uuid.UUID) -> None:
    """By an editor, or by the author whose text it stands beside."""
    note = await session.get(EditorialNote, note_id)
    if note is None:
        raise NotFound("Помітку не знайдено.")
    author_id = await session.scalar(select(Work.author_id).where(Work.id == note.work_id))
    if user.id != author_id and Permission.WORK_EDIT_ANY not in permissions_of(user):
        raise NotFound("Помітку не знайдено.")
    await session.delete(note)
    await session.commit()


async def propose(session: AsyncSession, user: User, slug: str, body: ProposalIn) -> None:
    work = await _as_editor(session, user, slug)
    if work.format == WorkFormat.BOOK:
        raise Invalid("Для книжок редакція лишає лише помітки.", "book")
    if body.body == work.body:
        raise Invalid("Текст не змінено.", "no_changes")
    # A new proposal takes the place of the one still waiting.
    await session.execute(
        delete(EditorialProposal).where(
            EditorialProposal.work_id == work.id, EditorialProposal.status == ProposalStatus.PENDING
        )
    )
    session.add(
        EditorialProposal(
            work_id=work.id,
            editor_id=user.id,
            body=body.body,
            base_body=work.body,
            comment=body.comment.strip(),
        )
    )
    await notify(
        session,
        [work.author_id],
        user.id,
        NotificationKind.EDITORIAL_PROPOSAL,
        group=f"editorial-proposal:{work.id}",
        subject=work.title,
        link=f"/works/{work.slug}",
    )
    audit.record(session, user, "editorial.propose", "work", work.id, work.title)
    await session.commit()


async def decide(session: AsyncSession, user: User, slug: str, proposal_id: uuid.UUID, accept: bool) -> None:
    work, _ = await _work(session, slug)
    row = await _pending(session, work.id)
    if user.id != work.author_id or row is None or row.id != proposal_id:
        raise NotFound("Пропозицію не знайдено.")
    row.decided_at = datetime.now(UTC)
    if not accept:
        row.status = ProposalStatus.DECLINED
        await session.commit()
        return
    if row.base_body != work.body:
        raise Conflict("Текст змінився після пропозиції редакції.", "stale")
    row.status = ProposalStatus.ACCEPTED
    # The author's own save: it keeps the earlier text in the history and commits the decision with it.
    await publications.update_draft(
        session, user, work.id, title=None, summary=None, body=row.body, category_id=None
    )
