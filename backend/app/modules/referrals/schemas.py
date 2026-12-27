"""API shapes of invitations."""

from app.api.schemas import In


class InvitationsOut(In):
    """One's own link and what it has brought. Who came is not told: only how many."""

    code: str
    link: str
    joined: int
    settled: int
    bonus_inviter: int
    bonus_friend: int
    visits_needed: int
    month_limit: int
    paid_this_month: int


class InviterOut(In):
    """Shown to a visitor who opened the link."""

    alias: str
    bonus: int
