"""The link a person shows on their page. Only a plain web address: others will press it."""

from urllib.parse import urlsplit

MAX_LINK = 500


def web_link(typed: str) -> str | None:
    """The address as it is kept, "" for none, None for what cannot be one."""
    address = typed.strip()
    if not address:
        return ""
    if "://" not in address:
        address = f"https://{address}"
    if len(address) > MAX_LINK or any(char.isspace() or not char.isprintable() for char in address):
        return None
    try:
        parts = urlsplit(address)
        host = parts.hostname or ""
    except ValueError:
        return None
    # "javascript:…" and "name@host" fall out here: no other scheme and no one hidden before the host.
    if parts.scheme not in ("http", "https") or "." not in host or "@" in parts.netloc or "\\" in address:
        return None
    return address
