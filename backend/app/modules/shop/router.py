"""The shop, the person's appearance, and the administrator's management of items."""

import uuid

from fastapi import APIRouter, Request, Response, status

from app.api.dependencies import SessionDep, UserDep
from app.modules.shop import service
from app.modules.shop.schemas import (
    AdminItemOut,
    AppearanceOut,
    DesignOut,
    Grant,
    ItemCreate,
    ItemUpdate,
    Purchase,
    PurchaseOut,
    ShopOut,
    Wear,
)

router = APIRouter()


@router.get("/shop/designs", tags=["shop"])
async def designs(session: SessionDep) -> list[DesignOut]:
    """Public: visitors see the badges and frames people wear."""
    return await service.all_designs(session)


@router.get("/shop/media/{media_id}", tags=["shop"], response_class=Response)
async def media(media_id: uuid.UUID, session: SessionDep) -> Response:
    picture = await service.media(session, media_id)
    # A changed picture gets a new address, so this one can be kept for good.
    return Response(
        picture.data,
        media_type=picture.content_type,
        headers={"Cache-Control": "public, max-age=31536000, immutable"},
    )


@router.get("/shop", tags=["shop"])
async def catalogue(user: UserDep, session: SessionDep) -> ShopOut:
    return await service.catalogue(session, user)


@router.post("/shop/items/{item_id}/purchase", tags=["shop"])
async def purchase(item_id: uuid.UUID, body: Purchase, user: UserDep, session: SessionDep) -> PurchaseOut:
    return await service.purchase(session, user, item_id, body.expected_price)


@router.put("/me/appearance", tags=["shop"])
async def wear(body: Wear, user: UserDep, session: SessionDep) -> AppearanceOut:
    return await service.wear(session, user, body.slots)


@router.delete("/me/appearance", tags=["shop"])
async def reset(user: UserDep, session: SessionDep) -> AppearanceOut:
    """Back to the standard look. Nothing owned is lost."""
    return await service.reset(session, user)


@router.get("/admin/shop/items", tags=["administration"])
async def items(actor: UserDep, session: SessionDep) -> list[AdminItemOut]:
    return await service.manage_items(session, actor)


@router.post("/admin/shop/items", tags=["administration"], status_code=status.HTTP_201_CREATED)
async def create(body: ItemCreate, actor: UserDep, session: SessionDep) -> AdminItemOut:
    return await service.create_item(session, actor, body)


@router.patch("/admin/shop/items/{item_id}", tags=["administration"])
async def update(item_id: uuid.UUID, body: ItemUpdate, actor: UserDep, session: SessionDep) -> AdminItemOut:
    return await service.update_item(session, actor, item_id, body)


@router.put("/admin/shop/items/{item_id}/preview", tags=["administration"])
async def preview(item_id: uuid.UUID, request: Request, actor: UserDep, session: SessionDep) -> AdminItemOut:
    """The body is the picture itself: PNG, JPEG or WEBP up to 512 KB."""
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > service.MAX_PREVIEW:
            break
    return await service.set_preview(session, actor, item_id, bytes(data))


@router.post(
    "/admin/shop/items/{item_id}/grants", tags=["administration"], status_code=status.HTTP_204_NO_CONTENT
)
async def grant(item_id: uuid.UUID, body: Grant, actor: UserDep, session: SessionDep) -> Response:
    await service.grant_item(session, actor, item_id, body.user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
