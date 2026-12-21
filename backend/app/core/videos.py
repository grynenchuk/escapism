"""Short videos for stories: what they are is decided by their bytes, not by what the request says."""

from app.core.errors import Invalid

# The web server lets this much through for story uploads alone (frontend/nginx).
MAX_VIDEO = 15 * 1024 * 1024
TYPES = ("video/mp4", "video/webm")
# The same container as MP4 also carries still pictures.
NOT_VIDEO = (b"heic", b"heix", b"hevc", b"mif1", b"msf1", b"avif", b"avis")


def video_type(data: bytes) -> str | None:
    if data[4:8] == b"ftyp" and data[8:12] not in NOT_VIDEO:
        return "video/mp4"
    if data.startswith(b"\x1a\x45\xdf\xa3") and b"webm" in data[:64]:
        return "video/webm"
    return None


def check_video(data: bytes, declared: str) -> str:
    """The content type of an acceptable upload."""
    if not data or len(data) > MAX_VIDEO:
        raise Invalid("Відео має бути до 15 МБ.", "bad_video")
    content_type = video_type(data)
    if content_type is None or content_type != declared.split(";")[0].strip().lower():
        raise Invalid("Підходять лише MP4 або WebM.", "bad_video")
    return content_type
