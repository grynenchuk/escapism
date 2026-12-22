"""API shapes for follows and people search."""

from app.api.schemas import In
from app.modules.users.appearance import public_appearance
from app.modules.users.models import Profile


class PersonOut(In):
    alias: str
    slug: str
    following: bool
    appearance: dict[str, str]

    @classmethod
    def of(cls, profile: Profile, following: bool) -> "PersonOut":
        return cls(
            alias=profile.alias,
            slug=profile.slug,
            following=following,
            appearance=public_appearance(profile.appearance, profile.premium_until),
        )
