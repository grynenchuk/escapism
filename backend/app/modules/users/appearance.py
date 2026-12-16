"""Which worn cosmetics other people see. The rest change only the owner's own screen."""

PUBLIC_SLOTS = frozenset({"badge", "frame", "icon", "cover", "effect"})


def public_appearance(appearance: dict[str, str] | None) -> dict[str, str]:
    return {slot: slug for slot, slug in (appearance or {}).items() if slot in PUBLIC_SLOTS}
