"""Pictures people upload: what they are is decided by their bytes, not by what the request says."""

from app.core.errors import Invalid

# The web server refuses request bodies over 1 MB.
MAX_IMAGE = 900 * 1024
TYPES = ("image/jpeg", "image/png", "image/webp")


def image_type(data: bytes) -> str | None:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def check_image(data: bytes, declared: str) -> str:
    """The content type of an acceptable upload."""
    if not data or len(data) > MAX_IMAGE:
        raise Invalid("Зображення має бути до 900 КБ.", "bad_image")
    content_type = image_type(data)
    if content_type is None or content_type != declared.split(";")[0].strip().lower():
        raise Invalid("Підходять лише PNG, JPEG або WEBP.", "bad_image")
    return content_type


def image_size(data: bytes) -> tuple[int, int] | None:
    """Width and height as the header gives them, or None when it gives none."""
    width = height = 0
    if data.startswith(b"\x89PNG") and data[12:16] == b"IHDR":
        width, height = int.from_bytes(data[16:20]), int.from_bytes(data[20:24])
    elif data.startswith(b"\xff\xd8"):
        at = 2
        # Segments follow one another until the one that starts a frame.
        while at + 9 <= len(data) and data[at] == 0xFF:
            marker = data[at + 1]
            if marker == 0xFF:  # padding
                at += 1
                continue
            if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
                height, width = int.from_bytes(data[at + 5 : at + 7]), int.from_bytes(data[at + 7 : at + 9])
                break
            at += 2 + int.from_bytes(data[at + 2 : at + 4])
    elif data[:4] == b"RIFF" and len(data) >= 30:
        chunk = data[12:16]
        if chunk == b"VP8 ":
            width = int.from_bytes(data[26:28], "little") & 0x3FFF
            height = int.from_bytes(data[28:30], "little") & 0x3FFF
        elif chunk == b"VP8L":
            bits = int.from_bytes(data[21:25], "little")
            width, height = (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
        elif chunk == b"VP8X":
            width = int.from_bytes(data[24:27], "little") + 1
            height = int.from_bytes(data[27:30], "little") + 1
    return (width, height) if width > 0 and height > 0 else None
