"""API shapes of the common chat."""

from pydantic import AwareDatetime

from app.api.schemas import In
from app.modules.chatroom.models import Channel
from app.modules.publications.schemas import AuthorOut
from app.modules.social.schemas import MessageOut


class ChatroomMessageOut(MessageOut):
    channel: Channel
    author: AuthorOut
    can_delete: bool
    # Whoever keeps order in the chat.
    moderator: bool = False
    pinned: bool = False
    can_pin: bool = False


class ChannelRead(In):
    """The time of the newest message seen, by the clock of the server that gave it."""

    until: AwareDatetime
