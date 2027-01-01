from datetime import datetime
from typing import Literal

from app.api.schemas import In

ActivityKind = Literal["like", "save", "repost", "reaction", "comment", "follow"]


class ActivityOut(In):
    kind: ActivityKind
    created_at: datetime
    title: str  # the work, the beginning of the post, or the author's name
    text: str  # the person's own words, for a comment
    link: str
