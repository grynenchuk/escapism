"""Addresses outside the API that the web server hands over to it. They are not part of the API contract,
so they stay out of the OpenAPI document."""

from collections.abc import Awaitable

from fastapi import APIRouter, Request, Response

from app.api.dependencies import SessionDep, SettingsDep
from app.core.errors import NotFound
from app.modules.seo import robots, service
from app.modules.seo.html import Page, render
from app.modules.seo.shell import Shell

router = APIRouter(include_in_schema=False)
# Crawlers and link previews ask with HEAD as well.
METHODS = ["GET", "HEAD"]


async def _html(request: Request, settings: SettingsDep, page: Awaitable[Page]) -> Response:
    status = 200
    try:
        found = await page
    except NotFound:
        found, status = service.missing(request.url.path), 404
    shell: Shell = request.app.state.shell
    html = await shell.get(settings.shell_source)
    rendered = None if html is None else render(html, found, settings.site_url.rstrip("/"))
    if rendered is None:
        # The web server answers with its own copy of the shell instead.
        return Response(status_code=503)
    return Response(
        rendered,
        status_code=status,
        media_type="text/html; charset=utf-8",
        headers={"Cache-Control": "no-cache"},
    )


def _file(content: str, media_type: str) -> Response:
    return Response(content, media_type=media_type, headers={"Cache-Control": "public, max-age=300"})


@router.api_route("/", methods=METHODS)
async def home(request: Request, session: SessionDep, settings: SettingsDep) -> Response:
    return await _html(request, settings, service.home(session, settings.site_url.rstrip("/")))


@router.api_route("/read", methods=METHODS)
async def read(request: Request, session: SessionDep, settings: SettingsDep) -> Response:
    return await _html(request, settings, service.catalogue(session, settings.site_url.rstrip("/")))


@router.api_route("/read/{slug}", methods=METHODS)
async def rubric(slug: str, request: Request, session: SessionDep, settings: SettingsDep) -> Response:
    return await _html(request, settings, service.rubric(session, settings.site_url.rstrip("/"), slug))


@router.api_route("/works/{slug}", methods=METHODS)
async def work(slug: str, request: Request, session: SessionDep, settings: SettingsDep) -> Response:
    return await _html(request, settings, service.work(session, settings.site_url.rstrip("/"), slug))


@router.api_route("/works/{slug}/chapters/{position}", methods=METHODS)
async def chapter(
    slug: str, position: str, request: Request, session: SessionDep, settings: SettingsDep
) -> Response:
    number = int(position) if position.isascii() and position.isdigit() and len(position) < 6 else 0
    return await _html(
        request, settings, service.chapter(session, settings.site_url.rstrip("/"), slug, number)
    )


@router.api_route("/authors/{slug}", methods=METHODS)
async def author(slug: str, request: Request, session: SessionDep, settings: SettingsDep) -> Response:
    return await _html(request, settings, service.author(session, settings.site_url.rstrip("/"), slug))


@router.api_route("/contests", methods=METHODS)
async def contest_list(request: Request, session: SessionDep, settings: SettingsDep) -> Response:
    return await _html(request, settings, service.contest_list(session, settings.site_url.rstrip("/")))


@router.api_route("/contests/{slug}", methods=METHODS)
async def contest(slug: str, request: Request, session: SessionDep, settings: SettingsDep) -> Response:
    return await _html(request, settings, service.contest(session, settings.site_url.rstrip("/"), slug))


@router.api_route("/events", methods=METHODS)
async def event_list(request: Request, session: SessionDep, settings: SettingsDep) -> Response:
    return await _html(request, settings, service.event_list(session, settings.site_url.rstrip("/")))


@router.api_route("/events/{slug}", methods=METHODS)
async def event(slug: str, request: Request, session: SessionDep, settings: SettingsDep) -> Response:
    return await _html(request, settings, service.event(session, settings.site_url.rstrip("/"), slug))


@router.api_route("/communities/{slug}", methods=METHODS)
async def community(slug: str, request: Request, session: SessionDep, settings: SettingsDep) -> Response:
    return await _html(request, settings, service.community(session, settings.site_url.rstrip("/"), slug))


@router.api_route("/privacy", methods=METHODS)
@router.api_route("/terms", methods=METHODS)
@router.api_route("/delete-account", methods=METHODS)
async def legal(request: Request, settings: SettingsDep) -> Response:
    name = request.url.path.strip("/")
    return await _html(request, settings, service.legal(settings.site_url.rstrip("/"), name))


@router.api_route("/publish", methods=METHODS)
async def publish(request: Request, settings: SettingsDep) -> Response:
    return await _html(request, settings, service.publish(settings.site_url.rstrip("/")))


@router.api_route("/sitemap.xml", methods=METHODS)
async def sitemap(session: SessionDep, settings: SettingsDep) -> Response:
    return _file(await service.sitemap(session, settings.site_url.rstrip("/")), "application/xml")


@router.api_route("/sitemap-{number}.xml", methods=METHODS)
async def sitemap_part(number: int, session: SessionDep, settings: SettingsDep) -> Response:
    return _file(
        await service.sitemap_part(session, settings.site_url.rstrip("/"), number), "application/xml"
    )


@router.api_route("/robots.txt", methods=METHODS)
async def robots_txt(settings: SettingsDep) -> Response:
    return _file(robots.robots_txt(settings.site_url.rstrip("/")), "text/plain; charset=utf-8")


@router.api_route("/llms.txt", methods=METHODS)
async def llms_txt(settings: SettingsDep) -> Response:
    return _file(robots.llms_txt(settings.site_url.rstrip("/")), "text/markdown; charset=utf-8")
