"""Every query and every new certificate."""

import uuid
from collections.abc import Sequence

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.certificates.models import Certificate, CertificateStatus, CertificateTemplate
from app.modules.users.models import Profile


class CertificateRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def templates(self) -> list[CertificateTemplate]:
        rows = await self.session.scalars(select(CertificateTemplate).order_by(CertificateTemplate.kind))
        return list(rows)

    async def template(self, kind: str) -> CertificateTemplate | None:
        return await self.session.get(CertificateTemplate, kind)

    async def add(self, row: Certificate) -> None:
        self.session.add(row)
        await self.session.flush()
        await self.session.refresh(row)

    async def by_number(self, number: str, *, lock: bool = False) -> Certificate | None:
        query = select(Certificate).where(Certificate.number == number)
        if lock:
            query = query.with_for_update()
        rows = await self.session.scalars(query.execution_options(populate_existing=True))
        return rows.first()

    async def issued_for(self, source: str) -> Certificate | None:
        rows = await self.session.scalars(
            select(Certificate).where(
                Certificate.source == source, Certificate.status == CertificateStatus.ISSUED
            )
        )
        return rows.first()

    async def of_user(self, user_id: uuid.UUID) -> list[Certificate]:
        rows = await self.session.scalars(
            select(Certificate)
            .where(Certificate.user_id == user_id, Certificate.status == CertificateStatus.ISSUED)
            .order_by(Certificate.issued_at.desc(), Certificate.number)
        )
        return list(rows)

    async def numbers(self, sources: Sequence[str]) -> dict[str, str]:
        if not sources:
            return {}
        rows = await self.session.execute(
            select(Certificate.source, Certificate.number).where(
                Certificate.source.in_(sources), Certificate.status == CertificateStatus.ISSUED
            )
        )
        return {source: number for source, number in rows}

    async def search(self, limit: int, offset: int) -> tuple[list[tuple[Certificate, Profile]], int]:
        total = await self.session.scalar(select(func.count()).select_from(Certificate))
        rows = await self.session.execute(
            select(Certificate, Profile)
            .join(Profile, Profile.user_id == Certificate.user_id)
            .order_by(Certificate.issued_at.desc(), Certificate.number)
            .limit(limit)
            .offset(offset)
        )
        return [(certificate, profile) for certificate, profile in rows], total or 0

    async def profile(self, user_id: uuid.UUID) -> Profile | None:
        return await self.session.get(Profile, user_id)
