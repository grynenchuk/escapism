"""Publication lifecycle. Every status change in the application goes through `check_transition`."""

from enum import StrEnum

from app.core.errors import Conflict, Forbidden
from app.domain.enums import WorkStatus as S
from app.domain.permissions import Permission


class Actor(StrEnum):
    AUTHOR = "author"  # the owner of the work
    REVIEWER = "reviewer"  # holds work.review
    PUBLISHER = "publisher"  # holds work.publish
    SYSTEM = "system"  # the scheduler


_A, _R, _P, _S = Actor.AUTHOR, Actor.REVIEWER, Actor.PUBLISHER, Actor.SYSTEM

TRANSITIONS: dict[tuple[S, S], frozenset[Actor]] = {
    (S.DRAFT, S.SUBMITTED): frozenset({_A}),
    (S.SUBMITTED, S.DRAFT): frozenset({_A}),  # withdrawn
    (S.SUBMITTED, S.IN_REVIEW): frozenset({_R}),
    (S.IN_REVIEW, S.APPROVED): frozenset({_R}),
    (S.IN_REVIEW, S.CHANGES_REQUESTED): frozenset({_R}),
    (S.IN_REVIEW, S.REJECTED): frozenset({_R}),
    (S.CHANGES_REQUESTED, S.SUBMITTED): frozenset({_A}),
    (S.REJECTED, S.DRAFT): frozenset({_A}),
    (S.APPROVED, S.IN_REVIEW): frozenset({_R}),  # decision reopened
    (S.APPROVED, S.SCHEDULED): frozenset({_P}),
    (S.APPROVED, S.PUBLISHED): frozenset({_P}),
    (S.SCHEDULED, S.APPROVED): frozenset({_P}),  # schedule cancelled
    (S.SCHEDULED, S.PUBLISHED): frozenset({_P, _S}),
    (S.PUBLISHED, S.APPROVED): frozenset({_P}),  # unpublished
    (S.PUBLISHED, S.ARCHIVED): frozenset({_A, _P}),
    (S.ARCHIVED, S.PUBLISHED): frozenset({_P}),
    (S.ARCHIVED, S.DRAFT): frozenset({_A}),
}

# The author may change the text only while it is in their hands.
AUTHOR_EDITABLE = frozenset({S.DRAFT, S.CHANGES_REQUESTED})
# The author must be told why.
FEEDBACK_REQUIRED = frozenset({S.CHANGES_REQUESTED, S.REJECTED})

LABELS = {
    S.DRAFT: "Чернетка",
    S.SUBMITTED: "Подано",
    S.IN_REVIEW: "На розгляді",
    S.CHANGES_REQUESTED: "Потрібні правки",
    S.REJECTED: "Відхилено",
    S.APPROVED: "Схвалено",
    S.SCHEDULED: "Заплановано",
    S.PUBLISHED: "Опубліковано",
    S.ARCHIVED: "В архіві",
}


def actors_for(is_author: bool, permissions: frozenset[Permission]) -> frozenset[Actor]:
    actors = set()
    if is_author:
        actors.add(Actor.AUTHOR)
    if Permission.WORK_REVIEW in permissions:
        actors.add(Actor.REVIEWER)
    if Permission.WORK_PUBLISH in permissions:
        actors.add(Actor.PUBLISHER)
    return frozenset(actors)


def check_transition(current: S, target: S, actors: frozenset[Actor]) -> None:
    allowed = TRANSITIONS.get((current, target))
    if allowed is None:
        raise Conflict(
            f"Неможливо змінити статус «{LABELS[current]}» на «{LABELS[target]}».", "invalid_transition"
        )
    if not allowed & actors:
        raise Forbidden()


def available(current: S, actors: frozenset[Actor]) -> list[S]:
    return [to for (frm, to), who in TRANSITIONS.items() if frm == current and who & actors]
