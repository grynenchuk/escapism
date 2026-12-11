from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.domain.permissions import Permission
from app.models import User
from app.repositories.system import SystemRepository
from app.services import audit
from app.services.access import require


class SiteConfig(BaseModel):
    """Every field here is read somewhere; defaults come from the legacy site."""

    model_config = ConfigDict(extra="ignore")

    site_name: str = Field("Escapism", min_length=1, max_length=60)
    tagline: str = Field("Час виходити з буденності", max_length=120)
    seo_title: str = Field("Escapism — український літературний простір", min_length=1, max_length=70)
    seo_description: str = Field(
        "Читай тексти без шуму, публікуй твори, знаходь нові українські голоси.", max_length=200
    )
    allow_indexing: bool = True
    registration_open: bool = True
    comments_enabled: bool = True


def get_config(db: Session) -> SiteConfig:
    return SiteConfig.model_validate(SystemRepository(db).settings().values)


def update_config(db: Session, actor: User, config: SiteConfig) -> SiteConfig:
    require(actor, Permission.SETTINGS_MANAGE)
    row = SystemRepository(db).settings()
    before, after = get_config(db).model_dump(), config.model_dump()
    changed = {k: {"from": before[k], "to": v} for k, v in after.items() if before[k] != v}
    if changed:
        row.values = after
        audit.record(db, actor, "settings.update", "settings", "site", "Налаштування сайту", changes=changed)
    db.commit()
    return config
