"""Requests whose body is a file rather than JSON."""

from typing import Any

from fastapi import Request

from app.core import sounds
from app.core.images import TYPES

# Tells the API description that the body is the picture itself.
IMAGE_BODY: dict[str, Any] = {
    "requestBody": {
        "required": True,
        "content": {name: {"schema": {"type": "string", "format": "binary"}} for name in TYPES},
    }
}

# A picture or a voice recording.
ATTACHMENT_BODY: dict[str, Any] = {
    "requestBody": {
        "required": True,
        "content": {
            name: {"schema": {"type": "string", "format": "binary"}} for name in (*TYPES, *sounds.TYPES)
        },
    }
}


async def read_body(request: Request, limit: int) -> bytes:
    """Stops reading once past the limit, so the result is longer than `limit` only when the body is."""
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > limit:
            break
    return bytes(data)
