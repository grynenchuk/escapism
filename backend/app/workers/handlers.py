"""What each kind of job does. Each phase registers its own."""

from app.modules.jobs.service import Handler

HANDLERS: dict[str, Handler] = {}
