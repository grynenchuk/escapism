"""Who may run, see and enter a contest. The one place these rules live; services ask here."""

from datetime import UTC, datetime

from app.modules.contests.models import Contest, ContestScope, ContestStatus, Judging
from app.modules.contests.schemas import ContestPhase, EnterBlock
from app.modules.users.models import User
from app.modules.users.permissions import Permission, permissions_of

# How many unfinished followers-only contests a basic organiser may have published at once.
BASIC_RUNNING_LIMIT = 3


def phase_of(contest: Contest, now: datetime) -> ContestPhase:
    if contest.submissions_open_at is None or now < contest.submissions_open_at:
        return "upcoming"
    if contest.submissions_close_at is None or now < contest.submissions_close_at:
        return "submissions"
    if contest.voting_close_at is None or now < contest.voting_close_at:
        return "voting"
    return "finished"


def announced(contest: Contest, now: datetime | None = None) -> bool:
    """Whether the outcome may be told: judging is over and the day of the announcement has come."""
    now = now or datetime.now(UTC)
    if contest.status != ContestStatus.PUBLISHED or phase_of(contest, now) != "finished":
        return False
    return contest.results_announce_at is None or now >= contest.results_announce_at


def administers(user: User | None) -> bool:
    return user is not None and Permission.EVENT_MANAGE_ANY in permissions_of(user)


def manages(contest: Contest, user: User | None, *, hosted: bool) -> bool:
    """`hosted`: the user owns or administers the contest's community. A community's contest is run by
    its hosts, whoever made it: a curator who is no longer one loses it."""
    if user is None:
        return False
    if administers(user):
        return True
    if contest.scope == ContestScope.COMMUNITY:
        return hosted
    return contest.curator_id == user.id


def entry_block(
    contest: Contest,
    user: User | None,
    *,
    member: bool,
    follows: bool,
    judge: bool,
    own_entries: int,
    participants: int,
) -> EnterBlock | None:
    """Why this person cannot send a poem now, or None if they can."""
    if contest.status != ContestStatus.PUBLISHED or phase_of(contest, datetime.now(UTC)) != "submissions":
        return "closed"
    if user is None:
        return "sign_in"
    if judge:
        return "judge"
    if contest.judging == Judging.JURY and contest.curator_id == user.id:
        return "organizer"
    if contest.scope == ContestScope.COMMUNITY and not member:
        return "not_member"
    if contest.scope == ContestScope.FOLLOWERS and contest.curator_id != user.id and not follows:
        return "not_following"
    if own_entries >= contest.max_entries_per_author:
        return "limit_reached"
    limit = contest.max_participants
    if not own_entries and limit is not None and participants >= limit:
        return "full"
    return None


BLOCK_MESSAGES: dict[EnterBlock, str] = {
    "closed": "Зараз ця дія недоступна.",
    "sign_in": "Увійди, щоб продовжити.",
    "judge": "Суддя не подає твори в конкурс, який судить.",
    "organizer": "Організатор конкурсу з журі не подає в нього твори.",
    "not_member": "Брати участь можуть лише учасники спільноти.",
    "not_following": "Брати участь можуть лише підписники організатора.",
    "limit_reached": "Ти вже подав найбільшу дозволену кількість творів.",
    "full": "У конкурсі вже найбільша кількість учасників.",
}
