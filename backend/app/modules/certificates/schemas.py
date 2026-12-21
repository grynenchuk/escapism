"""API shapes for certificates."""

import uuid
from datetime import datetime

from pydantic import Field

from app.api.schemas import In
from app.modules.certificates.models import Certificate, CertificateStatus, CertificateTemplate, TemplateKind


class CertificateOut(In):
    """What anyone holding the number may check."""

    number: str
    status: CertificateStatus
    heading: str
    line: str
    recipient: str
    title: str
    contest_title: str
    nomination: str
    entry_title: str
    place: str
    signer_name: str
    signer_title: str
    issued_at: datetime
    # The number that replaced this one.
    replaced_by: str | None

    @classmethod
    def of(cls, row: Certificate) -> "CertificateOut":
        fields = (
            "heading", "line", "recipient", "title", "contest_title", "nomination", "entry_title",
            "place", "signer_name", "signer_title",
        )  # fmt: skip
        return cls(
            number=row.number,
            status=CertificateStatus(row.status),
            issued_at=row.issued_at,
            replaced_by=row.replaced_by,
            **{name: row.data.get(name, "") for name in fields},
        )


class CertificateAdminOut(In):
    certificate: CertificateOut
    author_slug: str
    revoke_reason: str | None


class CertificateIssue(In):
    """For an award, or for an achievement an author holds."""

    award_id: uuid.UUID | None = None
    author_slug: str | None = Field(None, max_length=40)
    achievement_id: uuid.UUID | None = None


class TemplateOut(In):
    kind: TemplateKind
    heading: str
    line: str
    signer_name: str
    signer_title: str
    accent: str

    @classmethod
    def of(cls, row: CertificateTemplate) -> "TemplateOut":
        return cls(
            kind=TemplateKind(row.kind),
            heading=row.heading,
            line=row.line,
            signer_name=row.signer_name,
            signer_title=row.signer_title,
            accent=row.accent,
        )


class TemplateUpdate(In):
    heading: str | None = Field(None, min_length=1, max_length=60)
    line: str | None = Field(None, max_length=200)
    signer_name: str | None = Field(None, max_length=120)
    signer_title: str | None = Field(None, max_length=120)
    accent: str | None = Field(None, pattern=r"^#[0-9a-fA-F]{6}$")
