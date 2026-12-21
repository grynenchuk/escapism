"""Draws one certificate as a printable A4 landscape page. No database, no request: data in, bytes out.

The fonts are static cuts of Alegreya (the site's display face, SIL OFL), Latin and Cyrillic.
"""

from datetime import datetime
from pathlib import Path
from typing import cast
from zoneinfo import ZoneInfo

from fpdf import FPDF
from fpdf.enums import XPos, YPos

FONTS = Path(__file__).parent / "fonts"
WIDTH, HEIGHT = 297.0, 210.0
INK, QUIET, PAPER = (41, 37, 31), (98, 92, 83), (251, 248, 241)
MONTHS = (
    "січня", "лютого", "березня", "квітня", "травня", "червня",
    "липня", "серпня", "вересня", "жовтня", "листопада", "грудня",
)  # fmt: skip
# The quill stroke of the site's logo.
QUILL = (
    "M13 60C22 43 39 25 61 14 78 5 100 3 105 14c5 13-21 28-50 40-15 6-30 11-45 15 16-8 31-15 45-22 "
    "26-13 45-27 40-33-4-5-17-2-30 5-19 10-33 25-39 38-6 14 0 24 13 27 20 6 46 0 69-5 22-5 42-8 49 0 "
    "2 2 3 5 2 8-7-5-19-4-37 0-28 6-56 14-81 8-21-5-34-18-28-35Z"
)


def _rgb(hex_colour: str) -> tuple[int, int, int]:
    value = hex_colour.lstrip("#")
    return int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16)


def long_date(moment: datetime) -> str:
    local = moment.astimezone(ZoneInfo("Europe/Kyiv"))
    return f"{local.day} {MONTHS[local.month - 1]} {local.year} р."


class _Page(FPDF):
    def centred(
        self, y: float, text: str, size: float, *, style: str = "", colour: tuple[int, int, int] = INK,
        width: float = 230, lines: int = 2,
    ) -> float:  # fmt: skip
        """Centred text that shrinks until it takes at most `lines` lines. Returns where it ends."""
        if not text:
            return y
        while True:
            self.set_font("alegreya", style, size)
            height = size * 0.45
            wrapped = cast(list[str], self.multi_cell(width, height, text, dry_run=True, output="LINES"))
            if len(wrapped) <= lines or size <= 8:
                break
            size -= 1
        self.set_text_color(*colour)
        self.set_xy((WIDTH - width) / 2, y)
        self.multi_cell(width, height, text, align="C", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        return float(self.get_y())


def _decorate(page: _Page, accent: tuple[int, int, int]) -> None:
    page.set_fill_color(*PAPER)
    page.rect(0, 0, WIDTH, HEIGHT, style="F")
    page.set_draw_color(*accent)
    for inset, weight in ((9.0, 1.1), (12.0, 0.25)):
        page.set_line_width(weight)
        page.rect(inset, inset, WIDTH - 2 * inset, HEIGHT - 2 * inset)
    page.set_line_width(0.4)
    for x, step_x in ((16.0, 1), (WIDTH - 16, -1)):
        for y, step_y in ((16.0, 1), (HEIGHT - 16, -1)):
            page.line(x, y, x + 16 * step_x, y)
            page.line(x, y, x, y + 16 * step_y)
            page.circle(x=x + 3 * step_x, y=y + 3 * step_y, radius=0.9)


def _quill(page: _Page, accent: tuple[int, int, int], y: float) -> None:
    colour = "#{:02x}{:02x}{:02x}".format(*accent)
    path = f'<path fill="{colour}" d="{QUILL}"/>'
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 152 100">{path}</svg>'
    page.image(svg.encode(), x=(WIDTH - 24) / 2, y=y, w=24)


def render(number: str, data: dict[str, str], issued_at: datetime, link: str) -> bytes:
    accent = _rgb(data.get("accent", "#70434c"))
    page = _Page(orientation="L", unit="mm", format="A4")
    page.set_auto_page_break(False)
    page.set_margin(0)
    for style, name in (("", "Regular"), ("B", "Bold"), ("I", "Italic")):
        page.add_font("alegreya", style, FONTS / f"Alegreya-{name}.ttf")
    page.set_title(f"{data.get('heading', '')} {number}")
    page.set_author("Escapism")
    page.set_creation_date(issued_at)
    page.add_page()
    _decorate(page, accent)

    _quill(page, accent, 17)
    y = page.centred(33, "E S C A P I S M", 12, colour=QUIET)
    y = page.centred(y + 4, data.get("heading", "").upper(), 38, style="B", colour=accent, lines=1)
    y = page.centred(y + 1, data.get("line", ""), 15, style="I", colour=QUIET)
    y = page.centred(y + 6, data.get("recipient", ""), 34, style="B")
    page.set_draw_color(*accent)
    page.set_line_width(0.3)
    page.line(WIDTH / 2 - 45, y + 2, WIDTH / 2 + 45, y + 2)
    y = page.centred(y + 6, data.get("title", ""), 19)
    if contest := data.get("contest_title"):
        y = page.centred(y + 2, f"Конкурс «{contest}»", 14, colour=QUIET)
    details = [
        f"Номінація: {data['nomination']}" if data.get("nomination") else "",
        f"Твір: «{data['entry_title']}»" if data.get("entry_title") else "",
    ]
    page.centred(y + 1, "   ·   ".join(part for part in details if part), 12, style="I", colour=QUIET)

    foot = HEIGHT - 45
    page.set_line_width(0.2)
    page.line(30, foot + 11, 100, foot + 11)
    page.line(WIDTH - 100, foot + 11, WIDTH - 30, foot + 11)
    for x, top, bottom in (
        (30.0, long_date(issued_at), "Дата видачі"),
        (WIDTH - 100, data.get("signer_name", ""), data.get("signer_title", "") or "Підпис"),
    ):
        page.set_font("alegreya", "I", 13)
        page.set_text_color(*INK)
        page.set_xy(x, foot + 3)
        page.cell(70, 7, top, align="C")
        page.set_font("alegreya", "", 9)
        page.set_text_color(*QUIET)
        page.set_xy(x, foot + 12)
        page.cell(70, 5, bottom, align="C")

    page.centred(HEIGHT - 27, f"№ {number}", 11, style="B", colour=accent)
    page.set_font("alegreya", "", 8.5)
    page.set_text_color(*QUIET)
    page.set_xy(30, HEIGHT - 21)
    page.cell(WIDTH - 60, 4, f"Перевірити справжність: {link}", align="C", link=link)
    return bytes(page.output())
