"""Where the site is on social networks: one address per network, "" for none."""

from datetime import UTC, datetime

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.audit import service as audit
from app.modules.feedback.models import SocialLinks
from app.modules.feedback.schemas import SocialLinksIn, SocialLinksOut
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of, require


async def public(session: AsyncSession) -> SocialLinksOut:
    row = await session.get(SocialLinks, 1)
    return SocialLinksOut.model_validate(row, from_attributes=True) if row else SocialLinksOut()


async def save(session: AsyncSession, actor: User, body: SocialLinksIn) -> SocialLinksOut:
    """All the links at once: an empty one is taken off the page."""
    require(permissions_of(actor), Permission.SOCIALS_MANAGE)
    # Two first saves at once would both try to make the row.
    await session.execute(text("select pg_advisory_xact_lock(hashtext('social_links'))"))
    row = await session.get(SocialLinks, 1)
    if row is None:
        row = SocialLinks(id=1)
        session.add(row)
    links = body.model_dump()
    for network, address in links.items():
        setattr(row, network, address)
    row.updated_at = datetime.now(UTC)
    shown = [network for network, address in links.items() if address]
    audit.record(session, actor, "socials.update", "socials", "1", ", ".join(shown))
    await session.commit()
    return SocialLinksOut(**links)
