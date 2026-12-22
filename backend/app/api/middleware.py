import logging
import re
import time
import uuid

from starlette.datastructures import Headers, MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.logging import request_id
from app.modules.analytics import diagnostics

logger = logging.getLogger("app.access")

ACCEPTED_ID = re.compile(r"[A-Za-z0-9-]{8,64}")


class RequestContext:
    """Gives each request an ID, logs it once, and sets the headers every response needs.

    It wraps the whole application, so that responses to unexpected errors get the same treatment.
    """

    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        given = Headers(scope=scope).get("x-request-id", "")
        current = given if ACCEPTED_ID.fullmatch(given) else str(uuid.uuid4())
        scope.setdefault("state", {})["request_id"] = current
        token = request_id.set(current)
        started, status = time.perf_counter(), 500

        async def send_with_headers(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                headers = MutableHeaders(scope=message)
                headers["X-Request-ID"] = current
                headers["X-Content-Type-Options"] = "nosniff"
                headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
                if scope["path"].startswith("/api/"):
                    headers.setdefault("Cache-Control", "no-store")
            await send(message)

        try:
            await self.app(scope, receive, send_with_headers)
        finally:
            if not scope["path"].startswith("/health/"):
                # The query string may hold personal data, so it is left out.
                data = {
                    "method": scope["method"],
                    "path": scope["path"],
                    "status": status,
                    "ms": round((time.perf_counter() - started) * 1000, 1),
                }
                logger.info("request", extra={"data": data})
                await _count(scope, data["ms"], status)
            request_id.reset(token)


async def _count(scope: Scope, ms: float, status: int) -> None:
    """Counts the request under its route's pattern, so that no identifier of an address is kept."""
    route = getattr(scope.get("route"), "path", None)
    redis = getattr(getattr(scope.get("app"), "state", None), "redis", None)
    if route is None or redis is None or not scope["path"].startswith("/api/"):
        return
    try:
        await diagnostics.count_request(redis, f"{scope['method']} {route}", ms, status)
    except Exception:
        logger.warning("request not counted", exc_info=True)
