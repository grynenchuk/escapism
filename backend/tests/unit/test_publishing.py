"""The four scenarios decided by the product owner, and what follows from them."""

import pytest

from app.core.errors import Forbidden
from app.modules.publications.publishing import (
    AuthorStanding,
    PublishingRight,
    may_publish,
    require_may_publish,
    right_for_legacy_author,
)


def test_existing_author_with_published_works_keeps_direct_publishing() -> None:
    author = AuthorStanding(right=right_for_legacy_author(published_works=1))
    assert may_publish(author)
    require_may_publish(author)


def test_legacy_account_without_published_works_counts_as_new() -> None:
    assert right_for_legacy_author(published_works=0) is None


def test_new_account_has_no_right_to_publish() -> None:
    assert not may_publish(AuthorStanding())
    with pytest.raises(Forbidden) as refused:
        require_may_publish(AuthorStanding())
    assert refused.value.code == "review_required"


def test_new_author_may_publish_after_approval() -> None:
    require_may_publish(AuthorStanding(right=PublishingRight.APPROVED))


@pytest.mark.parametrize("right", [*PublishingRight, None])
def test_restricted_author_cannot_publish_whatever_their_right(right: PublishingRight | None) -> None:
    author = AuthorStanding(right=right, restricted=True)
    assert not may_publish(author)
    with pytest.raises(Forbidden) as refused:
        require_may_publish(author)
    assert refused.value.code == "publishing_restricted"


@pytest.mark.parametrize("right", list(PublishingRight))
def test_lifting_a_restriction_gives_the_right_back(right: PublishingRight) -> None:
    assert may_publish(AuthorStanding(right=right, restricted=False))
