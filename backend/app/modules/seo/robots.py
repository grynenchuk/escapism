"""The policy for crawlers, in one place, so the owner can change it."""

# Collect text to train models. Search engines and assistants that answer with a link are not listed:
# they follow the common rules below.
TRAINING_BOTS = (
    "GPTBot",
    "ClaudeBot",
    "Google-Extended",
    "CCBot",
    "Applebot-Extended",
    "meta-externalagent",
)

# The application reads these while it draws a public page; a crawler that runs JavaScript needs them.
PUBLIC_API = (
    "/api/v1/home",
    "/api/v1/categories",
    "/api/v1/works",
    "/api/v1/authors/",
    "/api/v1/contests",
    "/api/v1/events",
    "/api/v1/communities/",
    "/api/v1/me$",
)

PERSONAL = (
    "/account",
    "/appearance",
    "/chat",
    "/community",
    "/discover",
    "/messages",
    "/notifications",
    "/people",
    "/posts/",
    "/reader",
    "/shelf",
    "/rewards",
    "/shop",
    "/wallet",
    "/wheel",
    "/workspace",
    "/sign-in",
    "/register",
    "/forgot-password",
    "/reset-password",
    "/verify-email",
    "/communities/new",
    "/contests/new",
    "/events/new",
    "/contests/*/edit",
    "/events/*/edit",
    "/api/",
)


def robots_txt(site: str) -> str:
    lines = ["User-agent: *"]
    lines += [f"Allow: {path}" for path in PUBLIC_API]
    lines += [f"Disallow: {path}" for path in PERSONAL]
    lines.append("")
    lines += [f"User-agent: {bot}" for bot in TRAINING_BOTS]
    lines += ["Disallow: /", "", f"Sitemap: {site}/sitemap.xml", ""]
    return "\n".join(lines)


def llms_txt(site: str) -> str:
    return f"""# Escapism

> Український літературний простір: твори, автори, конкурси, події та спільноти.

## Головні розділи

- [Читати]({site}/read): опубліковані твори
- [Опублікувати свій твір]({site}/publish): як стати автором
- [Конкурси]({site}/contests)
- [Події]({site}/events)
- [Карта сайту]({site}/sitemap.xml)
"""
