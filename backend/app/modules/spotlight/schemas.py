from datetime import date

from app.api.schemas import In
from app.modules.publications.schemas import AuthorOut


class SpotlightOut(In):
    week: date
    author: AuthorOut | None
    voice: AuthorOut | None
