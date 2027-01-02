"""Tables of the social module. Rules live in the service."""

import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.infrastructure.database import Base, one_of
from app.infrastructure.sealed import SealedText
from app.modules.media.models import Media
from app.modules.publications.models import Work
from app.modules.users.models import Profile


class PostKind(StrEnum):
    POST = "post"
    ANNOUNCEMENT = "announcement"  # from those who run a community or an event


class PostStatus(StrEnum):
    DRAFT = "draft"
    SCHEDULED = "scheduled"  # out by itself once `published_at` arrives
    PUBLISHED = "published"
    HIDDEN = "hidden"  # by moderation
    REMOVED = "removed"


class ReactionKind(StrEnum):
    LIKE = "like"
    LOVE = "love"
    LAUGH = "laugh"
    WOW = "wow"
    SUPPORT = "support"
    # With Premium only.
    FIRE = "fire"
    CROWN = "crown"
    SPARKLE = "sparkle"
    ROFL = "rofl"
    MELT = "melt"
    QUILL = "quill"
    # Animated drawings, free to everyone.
    DANDELION = "dandelion"
    CANDLE = "candle"
    MOON = "moon"
    RIPPLE = "ripple"
    FEATHER = "feather"
    JESTER = "jester"
    CUP = "cup"
    LEAF = "leaf"
    LIGHTHOUSE = "lighthouse"
    HOURGLASS = "hourglass"
    COMET = "comet"
    MASK = "mask"
    PLANE = "plane"
    KEY = "key"
    SPROUT = "sprout"
    UMBRELLA = "umbrella"
    HUG = "hug"
    CLAP = "clap"
    KISS = "kiss"
    CRY = "cry"
    THINK = "think"
    PARTY = "party"
    SHY = "shy"
    SLEEPY = "sleepy"
    # Bought once with Sparks, then everywhere.
    ROSE = "rose"
    RAVEN = "raven"
    BUTTERFLY = "butterfly"
    LANTERN = "lantern"
    CRYSTAL = "crystal"
    PHOENIX = "phoenix"
    CAT = "cat"
    OWL = "owl"
    SNOWMAN = "snowman"
    BEAR = "bear"
    FIREWORKS = "fireworks"
    DRAGON = "dragon"
    SUN = "sun"
    RAINBOW = "rainbow"
    GHOST = "ghost"
    BALLOON = "balloon"
    COOKIE = "cookie"
    WRITING = "writing"
    EYE = "eye"
    MANICURE = "manicure"
    LIPBITE = "lipbite"
    PEPPER = "pepper"
    WILTED = "wilted"
    BLACKHEART = "blackheart"
    WINE = "wine"
    SKULL = "skull"
    HEARTBREAK = "heartbreak"
    ROCKET = "rocket"
    FOX = "fox"
    WHALE = "whale"
    JELLYFISH = "jellyfish"
    VOLCANO = "volcano"


PREMIUM_REACTIONS = frozenset(
    {
        ReactionKind.FIRE,
        ReactionKind.CROWN,
        ReactionKind.SPARKLE,
        ReactionKind.ROFL,
        ReactionKind.MELT,
        ReactionKind.QUILL,
    }
)


class Post(Base):
    """A post. A reply is a post with a parent; `root_id` is the top of its thread. A post may belong to
    one community or one event, never both."""

    __tablename__ = "posts"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    parent_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("posts.id", ondelete="CASCADE"))
    root_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("posts.id", ondelete="CASCADE"))
    # A post may point to a published work, shown as an attachment.
    work_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("works.id", ondelete="SET NULL"))
    body: Mapped[str] = mapped_column(Text)
    # The lines of the work this comment is about, copied when it was written.
    quote: Mapped[str | None] = mapped_column(String(500))
    # A discussion that is about a literary subject rather than one work.
    topic: Mapped[str | None] = mapped_column(String(120))
    kind: Mapped[str] = mapped_column(String(12), default=PostKind.POST, server_default="post")
    title: Mapped[str | None] = mapped_column(String(180))
    status: Mapped[str] = mapped_column(String(10), default=PostStatus.PUBLISHED, server_default="published")
    # When it came out or will come out; null for a draft. Feeds are ordered by it.
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    edited_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    pinned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Deleting the community or the event takes its posts along: they must never fall into the open.
    community_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("communities.id", ondelete="CASCADE"))
    event_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"))
    link_url: Mapped[str] = mapped_column(String(500), default="", server_default="")
    # The contest whose outcome the post tells; what it says is read from the contest, never from the writer.
    contest_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("contests.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    media: Mapped[list["PostMedia"]] = relationship(
        order_by="PostMedia.position", viewonly=True, lazy="selectin"
    )
    author: Mapped[Profile] = relationship(
        primaryjoin="foreign(Post.user_id) == Profile.user_id", viewonly=True, lazy="joined"
    )
    work: Mapped[Work | None] = relationship(lazy="joined")

    __table_args__ = (
        CheckConstraint("char_length(body) <= 5000", name="body_length"),
        CheckConstraint(one_of("kind", PostKind), name="kind"),
        CheckConstraint(one_of("status", PostStatus), name="status"),
        CheckConstraint("num_nonnulls(community_id, event_id) <= 1", name="one_place"),
        CheckConstraint("status not in ('published', 'scheduled') or published_at is not null", name="dated"),
        Index("ix_posts_published", "published_at"),
        Index("ix_posts_community_published", "community_id", "published_at"),
        Index("ix_posts_event_published", "event_id", "published_at"),
        Index("ix_posts_created", "created_at"),
        Index("ix_posts_user_created", "user_id", "created_at"),
        Index("ix_posts_parent_created", "parent_id", "created_at"),
        Index("ix_posts_work_created", "work_id", "created_at"),
        Index(
            "uq_posts_contest_community",
            "contest_id",
            "community_id",
            unique=True,
            postgresql_where=text("contest_id is not null and status <> 'removed'"),
        ),
    )


class PostLike(Base):
    __tablename__ = "post_likes"

    post_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("posts.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    kind: Mapped[str] = mapped_column(String(10), default=ReactionKind.LIKE, server_default="like")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        CheckConstraint(one_of("kind", ReactionKind), name="kind"),
        Index("ix_post_likes_user", "user_id"),
    )


class PostMedia(Base):
    __tablename__ = "post_media"

    post_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("posts.id", ondelete="CASCADE"), primary_key=True)
    media_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("media.id"), primary_key=True)
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # A voice recording, one to a post, has these; a picture has none. `wave` is how loud it is from its
    # beginning to its end, a digit for each part.
    seconds: Mapped[int | None] = mapped_column(Integer)
    wave: Mapped[str | None] = mapped_column(String(64))
    caption: Mapped[str | None] = mapped_column(String(80))

    media: Mapped[Media] = relationship(viewonly=True, lazy="selectin")

    __table_args__ = (Index("ix_post_media_media_id", "media_id"),)


class PostTag(Base):
    __tablename__ = "post_tags"

    post_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("posts.id", ondelete="CASCADE"), primary_key=True)
    tag: Mapped[str] = mapped_column(String(50), primary_key=True)

    __table_args__ = (Index("ix_post_tags_tag", "tag"),)


class PostMention(Base):
    __tablename__ = "post_mentions"

    post_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("posts.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)

    __table_args__ = (Index("ix_post_mentions_user_id", "user_id"),)


class NotificationKind(StrEnum):
    LIKE = "like"
    REPLY = "reply"
    WORK_COMMENT = "work_comment"  # to the author: someone begins a conversation under their work
    FOLLOW = "follow"
    MENTION = "mention"
    COMMUNITY_INVITE = "community_invite"
    EVENT_INVITE = "event_invite"
    TEAM_INVITE = "team_invite"
    EVENT_CHANGED = "event_changed"  # its time or place
    EVENT_CANCELLED = "event_cancelled"
    CONTEST_RESULTS = "contest_results"
    CONTEST_PUBLISHED = "contest_published"
    CONTEST_CLOSING = "contest_closing"  # entries close within a day
    CONTEST_JOINED = "contest_joined"
    CONTEST_FULL = "contest_full"
    CONTEST_CHANGED = "contest_changed"
    CONTEST_CANCELLED = "contest_cancelled"
    CONTEST_JUDGE_INVITE = "contest_judge_invite"
    CONTEST_JUDGING = "contest_judging"  # entries are ready for the jury
    DUEL_CHALLENGE = "duel_challenge"
    DUEL_UPDATE = "duel_update"  # accepted, declined or decided
    REQUEST_NEW = "request_new"  # something waits for the reader's decision
    REQUEST_APPROVED = "request_approved"
    REQUEST_REJECTED = "request_rejected"
    MEMBER_REMOVED = "member_removed"
    INVITE_ACCEPTED = "invite_accepted"
    INVITE_DECLINED = "invite_declined"
    ROLE_CHANGED = "role_changed"
    HONOUR_GRANTED = "honour_granted"  # a title, achievement, award, certificate or permission
    HONOUR_REVOKED = "honour_revoked"
    MODERATION = "moderation"
    MODERATION_LIFTED = "moderation_lifted"
    SPARKS_ADJUSTED = "sparks_adjusted"
    AUCTION_WON = "auction_won"
    COMPLAINT_DECIDED = "complaint_decided"
    SUGGESTION_ANSWERED = "suggestion_answered"
    EDITORIAL_NEW = "editorial_new"  # a new work the editors may work with
    EDITORIAL_NOTE = "editorial_note"
    EDITORIAL_PROPOSAL = "editorial_proposal"
    SYSTEM_ALERT = "system_alert"  # to administrators: the server needs attention, or has recovered
    USER_REGISTERED = "user_registered"  # to administrators: somebody new has joined
    STORY_LIKE = "story_like"
    STORY_COMMENT = "story_comment"  # to whoever made the story
    STORY_REPLY = "story_reply"  # to whoever is answered under a story
    REPOST = "repost"  # someone shares the reader's work on their own page
    SAVE = "save"  # someone puts the reader's work on their shelf
    MESSAGE_REACTION = "message_reaction"  # to whoever wrote the message, in any chat


class NotificationCategory(StrEnum):
    """What a person switches on and off."""

    MENTIONS = "mentions"
    REPLIES = "replies"
    REACTIONS = "reactions"
    FOLLOWS = "follows"
    INVITATIONS = "invitations"
    EVENT_UPDATES = "event_updates"
    CONTEST_RESULTS = "contest_results"
    CONTEST_NEWS = "contest_news"
    CONTEST_UPDATES = "contest_updates"
    JUDGING = "judging"
    DUELS = "duels"
    REQUESTS = "requests"
    DECISIONS = "decisions"
    HONOURS = "honours"


class NotificationChannel(StrEnum):
    IN_APP = "in_app"  # letters and push come later


class NotificationFrequency(StrEnum):
    INSTANT = "instant"
    DAILY = "daily"  # for letters, once there are digests
    OFF = "off"


CATEGORY_OF = {
    NotificationKind.LIKE: NotificationCategory.REACTIONS,
    NotificationKind.REPOST: NotificationCategory.REACTIONS,
    NotificationKind.SAVE: NotificationCategory.REACTIONS,
    NotificationKind.MESSAGE_REACTION: NotificationCategory.REACTIONS,
    NotificationKind.REPLY: NotificationCategory.REPLIES,
    NotificationKind.WORK_COMMENT: NotificationCategory.REPLIES,
    NotificationKind.FOLLOW: NotificationCategory.FOLLOWS,
    NotificationKind.MENTION: NotificationCategory.MENTIONS,
    NotificationKind.COMMUNITY_INVITE: NotificationCategory.INVITATIONS,
    NotificationKind.EVENT_INVITE: NotificationCategory.INVITATIONS,
    NotificationKind.TEAM_INVITE: NotificationCategory.INVITATIONS,
    NotificationKind.EVENT_CHANGED: NotificationCategory.EVENT_UPDATES,
    NotificationKind.EVENT_CANCELLED: NotificationCategory.EVENT_UPDATES,
    NotificationKind.CONTEST_RESULTS: NotificationCategory.CONTEST_RESULTS,
    NotificationKind.CONTEST_PUBLISHED: NotificationCategory.CONTEST_NEWS,
    NotificationKind.CONTEST_CLOSING: NotificationCategory.CONTEST_NEWS,
    NotificationKind.CONTEST_JOINED: NotificationCategory.CONTEST_UPDATES,
    NotificationKind.CONTEST_FULL: NotificationCategory.CONTEST_UPDATES,
    NotificationKind.CONTEST_CHANGED: NotificationCategory.CONTEST_UPDATES,
    NotificationKind.CONTEST_CANCELLED: NotificationCategory.CONTEST_UPDATES,
    NotificationKind.CONTEST_JUDGE_INVITE: NotificationCategory.JUDGING,
    NotificationKind.CONTEST_JUDGING: NotificationCategory.JUDGING,
    NotificationKind.DUEL_CHALLENGE: NotificationCategory.DUELS,
    NotificationKind.DUEL_UPDATE: NotificationCategory.DUELS,
    NotificationKind.REQUEST_NEW: NotificationCategory.REQUESTS,
    NotificationKind.REQUEST_APPROVED: NotificationCategory.DECISIONS,
    NotificationKind.REQUEST_REJECTED: NotificationCategory.DECISIONS,
    NotificationKind.MEMBER_REMOVED: NotificationCategory.DECISIONS,
    NotificationKind.INVITE_ACCEPTED: NotificationCategory.DECISIONS,
    NotificationKind.INVITE_DECLINED: NotificationCategory.DECISIONS,
    NotificationKind.ROLE_CHANGED: NotificationCategory.DECISIONS,
    NotificationKind.HONOUR_GRANTED: NotificationCategory.HONOURS,
    NotificationKind.HONOUR_REVOKED: NotificationCategory.HONOURS,
    NotificationKind.MODERATION: NotificationCategory.DECISIONS,
    NotificationKind.MODERATION_LIFTED: NotificationCategory.DECISIONS,
    NotificationKind.SPARKS_ADJUSTED: NotificationCategory.DECISIONS,
    NotificationKind.AUCTION_WON: NotificationCategory.DECISIONS,
    NotificationKind.COMPLAINT_DECIDED: NotificationCategory.DECISIONS,
    NotificationKind.SUGGESTION_ANSWERED: NotificationCategory.DECISIONS,
    NotificationKind.EDITORIAL_NEW: NotificationCategory.REQUESTS,
    NotificationKind.EDITORIAL_NOTE: NotificationCategory.DECISIONS,
    NotificationKind.EDITORIAL_PROPOSAL: NotificationCategory.DECISIONS,
    NotificationKind.SYSTEM_ALERT: NotificationCategory.DECISIONS,
    NotificationKind.USER_REGISTERED: NotificationCategory.DECISIONS,
    NotificationKind.STORY_LIKE: NotificationCategory.REACTIONS,
    NotificationKind.STORY_COMMENT: NotificationCategory.REPLIES,
    NotificationKind.STORY_REPLY: NotificationCategory.REPLIES,
}


def category_of(kind: NotificationKind) -> NotificationCategory:
    return CATEGORY_OF[kind]


class NotificationPreference(Base):
    """A row only where someone chose; without one a notification is on."""

    __tablename__ = "notification_preferences"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    category: Mapped[str] = mapped_column(String(20), primary_key=True)
    channel: Mapped[str] = mapped_column(String(10), primary_key=True)
    frequency: Mapped[str] = mapped_column(String(10))

    __table_args__ = (
        CheckConstraint(one_of("category", NotificationCategory), name="category"),
        CheckConstraint(one_of("channel", NotificationChannel), name="channel"),
        CheckConstraint(one_of("frequency", NotificationFrequency), name="frequency"),
    )


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    # None: the platform itself, or a member of its staff who is not named.
    actor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(40))
    post_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("posts.id", ondelete="CASCADE"))
    community_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("communities.id", ondelete="CASCADE"))
    event_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"))
    contest_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("contests.id", ondelete="CASCADE"))
    duel_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("duels.id", ondelete="CASCADE"))
    # What notifications are gathered by: the same key means the same matter.
    group_key: Mapped[str] = mapped_column(String(80))
    # For decisions: what it was about, why, and where it leads, as they were then.
    subject: Mapped[str] = mapped_column(String(200), default="", server_default="")
    note: Mapped[str] = mapped_column(String(500), default="", server_default="")
    link: Mapped[str] = mapped_column(String(200), default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    actor: Mapped[Profile | None] = relationship(
        primaryjoin="foreign(Notification.actor_id) == Profile.user_id", viewonly=True, lazy="joined"
    )
    post: Mapped[Post | None] = relationship(lazy="joined")

    __table_args__ = (
        CheckConstraint(one_of("kind", NotificationKind), name="kind"),
        CheckConstraint("user_id <> actor_id", name="not_self"),
        Index("ix_notifications_user_created", "user_id", "created_at"),
        Index("ix_notifications_user_group", "user_id", "group_key"),
    )


class MessageReactionKind(StrEnum):
    LIKE = "like"
    FIRE = "fire"
    LAUGH = "laugh"
    BRAVO = "bravo"
    BOOK = "book"
    # Animated drawings, free to everyone.
    DANDELION = "dandelion"
    CANDLE = "candle"
    MOON = "moon"
    RIPPLE = "ripple"
    FEATHER = "feather"
    JESTER = "jester"
    CUP = "cup"
    LEAF = "leaf"
    LIGHTHOUSE = "lighthouse"
    HOURGLASS = "hourglass"
    COMET = "comet"
    MASK = "mask"
    PLANE = "plane"
    KEY = "key"
    SPROUT = "sprout"
    UMBRELLA = "umbrella"
    HUG = "hug"
    CLAP = "clap"
    KISS = "kiss"
    CRY = "cry"
    THINK = "think"
    PARTY = "party"
    SHY = "shy"
    SLEEPY = "sleepy"
    # Bought once with Sparks, then everywhere.
    ROSE = "rose"
    RAVEN = "raven"
    BUTTERFLY = "butterfly"
    LANTERN = "lantern"
    CRYSTAL = "crystal"
    PHOENIX = "phoenix"
    CAT = "cat"
    OWL = "owl"
    SNOWMAN = "snowman"
    BEAR = "bear"
    FIREWORKS = "fireworks"
    DRAGON = "dragon"
    SUN = "sun"
    RAINBOW = "rainbow"
    GHOST = "ghost"
    BALLOON = "balloon"
    COOKIE = "cookie"
    WRITING = "writing"
    EYE = "eye"
    MANICURE = "manicure"
    LIPBITE = "lipbite"
    PEPPER = "pepper"
    WILTED = "wilted"
    BLACKHEART = "blackheart"
    WINE = "wine"
    SKULL = "skull"
    HEARTBREAK = "heartbreak"
    ROCKET = "rocket"
    FOX = "fox"
    WHALE = "whale"
    JELLYFISH = "jellyfish"
    VOLCANO = "volcano"


class Conversation(Base):
    """A private conversation between two people."""

    __tablename__ = "conversations"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_message_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ConversationMember(Base):
    __tablename__ = "conversation_members"

    conversation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    last_read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # The person deleted the conversation for themselves: nothing up to this moment is shown to them.
    cleared_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    __table_args__ = (Index("ix_conversation_members_user", "user_id"),)


class Message(Base):
    __tablename__ = "messages"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    conversation_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("conversations.id", ondelete="CASCADE"))
    sender_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    body: Mapped[str] = mapped_column(SealedText)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    edited_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reply_to_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("messages.id", ondelete="SET NULL"))
    # A picture or a voice recording; `body` may then be empty.
    attachment_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("media.id"))
    # How long a voice recording lasts, as the sender's browser measured it: the files often do not say.
    attachment_seconds: Mapped[int | None] = mapped_column(Integer)

    __table_args__ = (
        CheckConstraint(
            # Sealed text is longer than what was typed; the length of that is checked on the way in.
            "char_length(body) <= 12000 and (body <> '' or attachment_id is not null)",
            name="body_length",
        ),
        UniqueConstraint("attachment_id"),
        Index("ix_messages_conversation_created", "conversation_id", "created_at"),
        Index("ix_messages_reply_to_id", "reply_to_id"),
    )


class MessageReaction(Base):
    """One reaction of a person to a private message; choosing another replaces it."""

    __tablename__ = "message_reactions"

    message_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("messages.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    kind: Mapped[str] = mapped_column(String(10))

    __table_args__ = (CheckConstraint(one_of("kind", MessageReactionKind), name="kind"),)
