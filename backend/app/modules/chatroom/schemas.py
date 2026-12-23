"""API shapes of the common chat."""

from app.modules.chatroom.models import Channel
from app.modules.publications.schemas import AuthorOut
from app.modules.social.schemas import MessageOut


class ChatroomMessageOut(MessageOut):
    channel: Channel
    author: AuthorOut
    can_delete: bool
