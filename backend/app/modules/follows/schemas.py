"""API shapes for follows and people search."""

from app.api.schemas import In
from app.modules.users.appearance import public_appearance
from app.modules.users.models import Profile


class PersonOut(In):
    alias: str
    slug: str
    following: bool
    appearance: dict[str, str]
    online: bool

    @classmethod
    def of(cls, profile: Profile, following: bool, online: bool = False) -> "PersonOut":
        return cls(
            alias=profile.alias,
            slug=profile.slug,
            following=following,
            appearance=public_appearance(profile.appearance, profile.premium_until),
            online=online,
        )


class TopAuthorOut(PersonOut):
    likes: int
    followers: int

    @classmethod
    def ranked(cls, profile: Profile, following: bool, likes: int, followers: int) -> "TopAuthorOut":
        person = PersonOut.of(profile, following)
        return cls(**person.model_dump(), likes=likes, followers=followers)
