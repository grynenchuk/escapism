from fastapi import APIRouter, Depends

from app.api.dependencies import check_origin
from app.api.errors import ErrorResponse
from app.modules.audit.router import router as audit
from app.modules.auth.router import router as auth
from app.modules.communities.chat_router import router as community_chat
from app.modules.communities.router import router as communities
from app.modules.contests.router import router as contests
from app.modules.events.router import router as events
from app.modules.follows.router import router as follows
from app.modules.media.router import router as media
from app.modules.publications.character_router import router as characters
from app.modules.publications.router import router as publications
from app.modules.shop.router import router as shop
from app.modules.social.router import router as social
from app.modules.stories.router import router as stories
from app.modules.users.router import router as users
from app.modules.wallet.router import router as wallet

# Every endpoint documents the shared error format, and every change must come from the site itself.
router = APIRouter(
    prefix="/api/v1", responses={"default": {"model": ErrorResponse}}, dependencies=[Depends(check_origin)]
)
router.include_router(auth)
router.include_router(community_chat)
router.include_router(users)
router.include_router(audit)
router.include_router(publications)
router.include_router(characters)
router.include_router(stories)
router.include_router(follows)
router.include_router(social)
router.include_router(wallet)
router.include_router(shop)
router.include_router(communities)
router.include_router(events)
router.include_router(contests)
router.include_router(media)
