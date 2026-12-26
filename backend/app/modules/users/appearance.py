"""Which worn cosmetics other people see. The rest change only the owner's own screen.

Premium items stay worn when a subscription ends, but stop showing until it is bought again. Their slugs
start with `PREMIUM_PREFIX` (the shop enforces it), so this needs no query.
"""

from datetime import UTC, datetime

PUBLIC_SLOTS = frozenset({"avatar", "badge", "bookplate", "frame", "icon", "cover", "effect", "photo"})
PREMIUM_PREFIX = "premium-"


def is_premium(until: datetime | None) -> bool:
    return until is not None and until > datetime.now(UTC)


def worn(appearance: dict[str, str] | None, premium_until: datetime | None) -> dict[str, str]:
    """What the person has on right now."""
    active = is_premium(premium_until)
    return {
        slot: slug
        for slot, slug in (appearance or {}).items()
        if active or not slug.startswith(PREMIUM_PREFIX)
    }


def public_appearance(appearance: dict[str, str] | None, premium_until: datetime | None) -> dict[str, str]:
    """What others see. `premium` is not an item: it asks for the mark next to the name."""
    shown = {slot: slug for slot, slug in worn(appearance, premium_until).items() if slot in PUBLIC_SLOTS}
    if is_premium(premium_until):
        shown["premium"] = "1"
    return shown
