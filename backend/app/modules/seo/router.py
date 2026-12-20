"""HTML fragments and files for crawlers. Outside /api: they are part of the site, not of the API."""

from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse, PlainTextResponse, Response

from app.api.dependencies import SessionDep
from app.modules.seo import service

router = APIRouter(include_in_schema=False)


def _site(request: Request) -> str:
    return str(request.app.state.settings.site_url)


@router.get("/seo/works/{slug}/head")
async def work_head(slug: str, request: Request, session: SessionDep) -> HTMLResponse:
    return HTMLResponse(await service.head(session, _site(request), slug))


@router.get("/seo/works/{slug}/body")
async def work_body(slug: str, session: SessionDep) -> HTMLResponse:
    return HTMLResponse(await service.body(session, slug))


@router.get("/seo/works/{slug}/chapters/{position}/head")
async def chapter_head(slug: str, position: int, request: Request, session: SessionDep) -> HTMLResponse:
    return HTMLResponse(await service.head(session, _site(request), slug, position))


@router.get("/seo/works/{slug}/chapters/{position}/body")
async def chapter_body(slug: str, position: int, session: SessionDep) -> HTMLResponse:
    return HTMLResponse(await service.body(session, slug, position))


@router.get("/seo/sitemap.xml")
async def sitemap(request: Request, session: SessionDep) -> Response:
    return Response(await service.sitemap(session, _site(request)), media_type="application/xml")


@router.get("/seo/robots.txt")
async def robots(request: Request) -> PlainTextResponse:
    return PlainTextResponse(service.robots(_site(request)))
