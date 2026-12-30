"""API shapes for stories."""

import uuid
from datetime import datetime
from typing import Annotated, Literal, get_args
from urllib.parse import urlsplit

from pydantic import Field, field_validator

from app.api.schemas import In
from app.core.config import get_settings
from app.modules.media.schemas import media_url
from app.modules.publications.schemas import AuthorOut, WorkCard
from app.modules.stories.models import Story, StoryComment

Background = Literal["plum", "ink", "sea", "sun", "rose", "night", "dawn", "moss"]
SpecialBackground = Literal["manuscript", "starry", "aurora", "velvet"]
Font = Literal["classic", "modern", "book", "typewriter", "headline", "script", "verse"]
SpecialFont = Literal["letter", "poster", "tale"]
Frame = Literal[
    "",
    "gold",
    "laurel",
    "stamp",
    "corners",
    "pearls",
    "lace",
    "arch",
    "deco",
    "vine",
    "moon",
    "frost",
    "silk",
]
# Bought with Sparks: each is the item `story-<part>-<look>` of the shop.
SPECIAL = {"background": get_args(SpecialBackground), "font": get_args(SpecialFont)}


class StoryText(In):
    """One line of text over a story; `x` and `y` are its centre, in per cent of the story."""

    text: str = Field(min_length=1, max_length=200)
    x: float = Field(50, ge=0, le=100)
    y: float = Field(50, ge=0, le=100)
    size: Literal["small", "medium", "large"] = "medium"
    scale: float = Field(1, ge=0.4, le=4)  # how much larger than `size` it was stretched
    angle: float = Field(0, ge=-180, le=180)  # degrees, clockwise
    color: str = Field("#ffffff", pattern=r"^#[0-9a-fA-F]{6}$")
    plate: bool = False  # a backing that keeps it readable over a picture
    font: Font | SpecialFont = "classic"
    align: Literal["left", "center", "right"] = "center"


Texts = Annotated[list[StoryText], Field(max_length=8)]


class StoryPlace(In):
    """Where a card stands: its centre in per cent of the story, how much it is stretched and turned."""

    x: float = Field(50, ge=0, le=100)
    y: float = Field(50, ge=0, le=100)
    scale: float = Field(1, ge=0.4, le=4)
    angle: float = Field(0, ge=-180, le=180)


class StoryPost(In):
    """The post or the comment on a story's card."""

    id: uuid.UUID
    title: str | None
    text: str
    author: AuthorOut
    comment: bool
    work_title: str | None


class StoryLink(In):
    """A web address on a story; without a label the viewer is shown its domain."""

    url: str = Field(min_length=1, max_length=500)
    label: str = Field("", max_length=40)

    @field_validator("url")
    @classmethod
    def web_address(cls, value: str) -> str:
        # Only plain web pages: no scripts, no files, no name and password inside the address.
        parts = urlsplit(value)
        host = parts.hostname or ""
        plain = not any(char.isspace() or char == "\\" or not char.isprintable() for char in value)
        # The site's own pages are welcome whatever its address is, `localhost` included.
        own = parts.netloc == urlsplit(get_settings().site_url).netloc
        if (
            parts.scheme not in ("http", "https")
            or ("." not in host and not own)
            or "@" in parts.netloc
            or not plain
        ):
            raise ValueError("Потрібне посилання на вебсторінку: https://…")
        return value


class StoryCreate(In):
    # Left out: one's own story. Given: the community's, by its staff only.
    community_slug: str | None = Field(None, min_length=1, max_length=110)
    work_slug: str | None = Field(None, min_length=1, max_length=110)
    media_id: uuid.UUID | None = None
    caption: str = Field("", max_length=240)
    texts: Texts = Field(default_factory=list)
    background: Background | SpecialBackground = "plum"
    link: StoryLink | None = None
    post_id: uuid.UUID | None = None
    card: StoryPlace | None = None
    frame: Frame = ""


class StoryUpdate(In):
    """A field that is left out stays as it is. Null takes the work, the post, the file or the link
    away, and puts the card back in the middle."""

    work_slug: str | None = Field(None, min_length=1, max_length=110)
    media_id: uuid.UUID | None = None
    caption: str | None = Field(None, max_length=240)
    texts: Texts | None = None
    background: Background | SpecialBackground | None = None
    link: StoryLink | None = None
    post_id: uuid.UUID | None = None
    card: StoryPlace | None = None
    frame: Frame | None = None


class StoryCommunity(In):
    slug: str
    name: str


class StoryMedia(In):
    id: uuid.UUID
    url: str
    content_type: str


class StoryOut(In):
    id: uuid.UUID
    caption: str
    texts: list[StoryText]
    background: Background | SpecialBackground
    link: StoryLink | None
    post: StoryPost | None
    card: StoryPlace | None
    frame: Frame
    created_at: datetime
    expires_at: datetime
    edited_at: datetime | None
    author: AuthorOut
    community: StoryCommunity | None  # null: the author's own story
    work: WorkCard | None
    media: StoryMedia | None
    can_edit: bool
    can_delete: bool
    seen: bool
    likes: int
    liked: bool
    comments: int
    views: int | None  # null for everyone but those who manage the story

    @classmethod
    def of(
        cls,
        story: Story,
        *,
        community: tuple[str, str] | None = None,
        post: StoryPost | None = None,
        can_edit: bool = False,
        can_delete: bool = False,
        seen: bool = False,
        likes: int = 0,
        liked: bool = False,
        comments: int = 0,
        views: int | None = None,
    ) -> "StoryOut":
        media = story.media
        return cls(
            id=story.id,
            caption=story.caption,
            texts=[StoryText.model_validate(item) for item in story.texts],
            background=story.background,
            link=StoryLink.model_validate(story.link) if story.link else None,
            post=post,
            card=StoryPlace.model_validate(story.card) if story.card else None,
            frame=story.frame,
            created_at=story.created_at,
            expires_at=story.expires_at,
            edited_at=story.edited_at,
            author=AuthorOut.of(story.author),
            community=StoryCommunity(slug=community[0], name=community[1]) if community else None,
            work=WorkCard.of(story.work) if story.work else None,
            media=StoryMedia(id=media.id, url=media_url(media.id), content_type=media.content_type)
            if media
            else None,
            can_edit=can_edit,
            can_delete=can_delete,
            seen=seen,
            likes=likes,
            liked=liked,
            comments=comments,
            views=views,
        )


class StoryViewerOut(In):
    author: AuthorOut
    viewed_at: datetime | None  # null: not kept, or the person hides when they are here


class StoryViewsOut(In):
    viewers: list[StoryViewerOut]  # open profiles only, the latest first
    closed: int  # how many more looked with a closed profile


class StoryCommentCreate(In):
    body: str = Field(min_length=1, max_length=500)


class StoryCommentOut(In):
    id: uuid.UUID
    body: str
    created_at: datetime
    author: AuthorOut
    can_delete: bool

    @classmethod
    def of(cls, comment: StoryComment, can_delete: bool) -> "StoryCommentOut":
        return cls(
            id=comment.id,
            body=comment.body,
            created_at=comment.created_at,
            author=AuthorOut.of(comment.author),
            can_delete=can_delete,
        )
