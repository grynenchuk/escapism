"""Voice messages: what a file is is decided by its bytes, not by what the request says."""

from app.core.errors import Invalid
from app.core.videos import NOT_VIDEO

# Five minutes as browsers record them. The web server lets this much through for messages (frontend/nginx).
MAX_SOUND = 5 * 1024 * 1024
MAX_SECONDS = 5 * 60
TYPES = ("audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg")


def sound_type(data: bytes) -> str | None:
    if data.startswith(b"\x1a\x45\xdf\xa3") and b"webm" in data[:64]:
        return "audio/webm"
    if data.startswith(b"OggS"):
        return "audio/ogg"
    if data[4:8] == b"ftyp" and data[8:12] not in NOT_VIDEO:
        return "audio/mp4"
    # An MP3: its tags, or the first frame at once (layer III, never the layer 0 of AAC streams).
    if data.startswith(b"ID3") or (data[:1] == b"\xff" and data[1:2] in (b"\xfb", b"\xf3", b"\xf2", b"\xfa")):
        return "audio/mpeg"
    return None


def check_sound(data: bytes, declared: str) -> str:
    """The content type of an acceptable recording."""
    if not data or len(data) > MAX_SOUND:
        raise Invalid("Голосове повідомлення має бути до 5 МБ.", "bad_sound")
    content_type = sound_type(data)
    if content_type is None or content_type != declared.split(";")[0].strip().lower():
        raise Invalid("Такий звуковий запис не підтримується.", "bad_sound")
    return content_type
