"""Who may publish without editorial review.

The rules, as decided by the product owner on 2026-12-11:

| Author                                   | May publish directly                 |
| ---------------------------------------- | ------------------------------------ |
| had published works on the legacy site   | yes                                  |
| newly registered                         | no, works go through review          |
| new, approved by the editorial team      | yes                                  |
| temporarily restricted                   | no, until the restriction is lifted  |

A restriction does not cancel the right. It suspends it, so lifting the restriction gives the right back.
"""

from dataclasses import dataclass
from enum import StrEnum

from app.core.errors import Forbidden


class PublishingRight(StrEnum):
    """Why the author may publish directly. Kept so that the right can be explained later."""

    EXISTING_AUTHOR = "existing_author"
    APPROVED = "approved"


@dataclass(frozen=True)
class AuthorStanding:
    right: PublishingRight | None = None  # a new account has none
    restricted: bool = False


def right_for_legacy_author(published_works: int) -> PublishingRight | None:
    """Used once per account by the migration."""
    return PublishingRight.EXISTING_AUTHOR if published_works > 0 else None


def may_publish(author: AuthorStanding) -> bool:
    return author.right is not None and not author.restricted


def require_may_publish(author: AuthorStanding) -> None:
    if author.restricted:
        raise Forbidden("Публікування тимчасово обмежено.", "publishing_restricted")
    if author.right is None:
        raise Forbidden("Цей твір спершу має переглянути редакція.", "review_required")
