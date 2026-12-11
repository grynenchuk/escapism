from enum import StrEnum


class WorkFormat(StrEnum):
    POST = "post"  # a single text: poem, short prose
    ARTICLE = "article"
    BOOK = "book"  # has chapters


class WorkStatus(StrEnum):
    DRAFT = "draft"
    SUBMITTED = "submitted"
    IN_REVIEW = "in_review"
    CHANGES_REQUESTED = "changes_requested"
    REJECTED = "rejected"
    APPROVED = "approved"
    SCHEDULED = "scheduled"
    PUBLISHED = "published"
    ARCHIVED = "archived"


class ChapterStatus(StrEnum):
    DRAFT = "draft"
    PUBLISHED = "published"


class UserStatus(StrEnum):
    ACTIVE = "active"
    SUSPENDED = "suspended"


class MediaStatus(StrEnum):
    PENDING = "pending"
    READY = "ready"
    FAILED = "failed"


class JobStatus(StrEnum):
    PENDING = "pending"
    RUNNING = "running"
    SUCCEEDED = "succeeded"
    DEAD = "dead"


class ReportStatus(StrEnum):
    OPEN = "open"
    UPHELD = "upheld"
    DISMISSED = "dismissed"
