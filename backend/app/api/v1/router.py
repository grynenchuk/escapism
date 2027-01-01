from fastapi import APIRouter, Depends

from app.api.dependencies import check_origin
from app.api.errors import ErrorResponse
from app.modules.achievements.router import router as honours
from app.modules.activity.router import router as activity
from app.modules.admin.router import router as admin
from app.modules.analytics.collect import router as collect
from app.modules.analytics.router import own as own_analytics
from app.modules.analytics.router import router as analytics
from app.modules.auction.router import router as auction
from app.modules.audit.router import router as audit
from app.modules.auth.router import router as auth
from app.modules.awards.router import router as awards
from app.modules.certificates.router import router as certificates
from app.modules.chatroom.router import router as chatroom
from app.modules.communities.chat_router import me_router as my_group_chats
from app.modules.communities.chat_router import router as community_chat
from app.modules.communities.router import router as communities
from app.modules.contests.router import router as contests
from app.modules.decor.router import router as decor
from app.modules.discipline.router import router as discipline
from app.modules.duels.router import router as duels
from app.modules.editorial.router import router as editorial
from app.modules.events.router import router as events
from app.modules.feedback.router import router as feedback
from app.modules.follows.router import router as follows
from app.modules.mailing.router import router as mailing
from app.modules.media.router import router as media
from app.modules.monthly.router import router as monthly
from app.modules.premium.router import router as premium
from app.modules.publications.character_router import router as characters
from app.modules.publications.note_router import router as notes
from app.modules.publications.outline_router import router as outline
from app.modules.publications.router import router as publications
from app.modules.reactions.router import router as reactions
from app.modules.referrals.router import router as referrals
from app.modules.shop.router import router as shop
from app.modules.showcase.router import router as showcase
from app.modules.simulator.router import router as simulator
from app.modules.social.router import router as social
from app.modules.spotlight.router import router as spotlight
from app.modules.stories.router import router as stories
from app.modules.titles.router import router as titles
from app.modules.users.router import router as users
from app.modules.wallet.router import router as wallet

# Every endpoint documents the shared error format, and every change must come from the site itself.
router = APIRouter(
    prefix="/api/v1", responses={"default": {"model": ErrorResponse}}, dependencies=[Depends(check_origin)]
)
router.include_router(activity)
router.include_router(auth)
router.include_router(discipline)
router.include_router(chatroom)
router.include_router(community_chat)
router.include_router(my_group_chats)
router.include_router(users)
router.include_router(audit)
router.include_router(publications)
router.include_router(characters)
router.include_router(outline)
router.include_router(notes)
router.include_router(stories)
router.include_router(follows)
router.include_router(social)
router.include_router(simulator)
router.include_router(wallet)
router.include_router(shop)
router.include_router(monthly)
router.include_router(referrals)
router.include_router(mailing)
router.include_router(premium)
router.include_router(auction)
router.include_router(showcase)
router.include_router(spotlight)
router.include_router(communities)
router.include_router(editorial)
router.include_router(events)
router.include_router(contests)
router.include_router(duels)
router.include_router(reactions)
router.include_router(honours)
router.include_router(awards)
router.include_router(titles)
router.include_router(certificates)
router.include_router(media)
router.include_router(analytics)
router.include_router(own_analytics)
router.include_router(collect)
router.include_router(admin)
router.include_router(feedback)
router.include_router(decor)
