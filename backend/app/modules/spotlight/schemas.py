from datetime import date

from app.api.schemas import In
from app.modules.publications.schemas import AuthorOut


class MyWeekWork(In):
    slug: str
    title: str
    likes: int
    reposts: int
    points: int


class MySpotlightOut(In):
    """One's own standing in the week that is running. Nobody else's numbers."""

    # The Monday the week began, and the Monday it is decided.
    week: date
    decided_on: date
    like_points: int
    repost_points: int
    # The works published this week, and their points for one work on average.
    works: list[MyWeekWork]
    average: float
    # The week the person was the author of the week, if ever: it happens once.
    won_week: date | None
    # For the new voice: whether they joined lately enough, and all they were given this week.
    voice_eligible: bool
    voice_points: int
    voice_won_week: date | None


class WeekAuthorOut(In):
    week: date
    author: AuthorOut


class SpotlightOut(In):
    week: date
    author: AuthorOut | None
    voice: AuthorOut | None
