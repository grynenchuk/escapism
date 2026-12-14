"""API shapes for follows and people search."""

from app.api.schemas import In
from app.modules.users.models import Profile


class PersonOut(In):
    alias: str
    slug: str
    following: bool

    @classmethod
    def of(cls, profile: Profile, following: bool) -> "PersonOut":
        return cls(alias=profile.alias, slug=profile.slug, following=following)
