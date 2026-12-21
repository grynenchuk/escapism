"""Public checking and downloading of certificates, and their administration."""

from typing import Annotated

from fastapi import APIRouter, Query, Request, Response, status

from app.api import rate_limit
from app.api.dependencies import RedisDep, SessionDep, SettingsDep, UserDep
from app.api.schemas import Page
from app.modules.certificates import service
from app.modules.certificates.models import TemplateKind
from app.modules.certificates.schemas import (
    CertificateAdminOut,
    CertificateIssue,
    CertificateOut,
    TemplateOut,
    TemplateUpdate,
)
from app.modules.titles.schemas import Reason

router = APIRouter(tags=["certificates"])


@router.get("/certificates/{number}")
async def verify_certificate(number: str, session: SessionDep) -> CertificateOut:
    return await service.verify(session, number)


@router.get(
    "/certificates/{number}/pdf",
    response_class=Response,
    responses={200: {"content": {"application/pdf": {}}}},
)
async def certificate_pdf(
    number: str, request: Request, session: SessionDep, settings: SettingsDep, redis: RedisDep
) -> Response:
    await rate_limit.check(redis, "pdf", rate_limit.client_address(request))
    name, content = await service.document(session, number, settings.site_url)
    return Response(
        content,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{name}.pdf"', "Cache-Control": "no-store"},
    )


@router.get("/admin/certificates")
async def certificates(
    user: UserDep,
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[CertificateAdminOut]:
    items, total = await service.listing(session, user, limit, offset)
    return Page(items=items, total=total)


@router.post("/admin/certificates", status_code=status.HTTP_201_CREATED)
async def issue_certificate(body: CertificateIssue, user: UserDep, session: SessionDep) -> CertificateOut:
    return await service.issue(session, user, body)


@router.post("/admin/certificates/{number}/reissue", status_code=status.HTTP_201_CREATED)
async def reissue_certificate(number: str, user: UserDep, session: SessionDep) -> CertificateOut:
    return await service.reissue(session, user, number)


@router.post("/admin/certificates/{number}/revoke", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_certificate(number: str, body: Reason, user: UserDep, session: SessionDep) -> Response:
    await service.revoke(session, user, number, body.reason)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/admin/certificate-templates")
async def certificate_templates(user: UserDep, session: SessionDep) -> list[TemplateOut]:
    return await service.templates(session, user)


@router.patch("/admin/certificate-templates/{kind}")
async def change_certificate_template(
    kind: TemplateKind, body: TemplateUpdate, user: UserDep, session: SessionDep
) -> TemplateOut:
    return await service.change_template(session, user, kind, body)
