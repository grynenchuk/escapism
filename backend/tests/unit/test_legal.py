"""The legal pages: the full text without scripts, and one version everywhere."""

import pytest

from app.modules.seo import service
from app.modules.users.service import LEGAL_VERSION


@pytest.mark.parametrize("name", ["privacy", "terms", "delete-account"])
async def test_a_legal_page_carries_its_text(name: str) -> None:
    page = await service.legal("https://site.test", name)
    assert page.path == f"/{name}" and page.index and page.description
    assert "mailto:" in page.body and "](" not in page.body
    for section in service.LEGAL["documents"][name]["sections"]:
        assert f"<h2>{section['title']}</h2>" in page.body


def test_people_accept_the_version_that_is_shown() -> None:
    assert service.LEGAL["version"] == LEGAL_VERSION
