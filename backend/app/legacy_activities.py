"""Duels, contests and events of the old site. Part of `legacy_import`, after the accounts and communities.

Running it again adds only what is missing. Nobody is notified about old news.

The new site has no knockout contests, so the two old ones arrive as drafts that only their organiser
sees: publishing them would show texts that their authors never published.
"""

import uuid
from collections import Counter
from datetime import date, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.text import excerpt, slugify, without_addresses
from app.legacy_content import title_of
from app.legacy_dump import Row, moment, rich_text
from app.modules.achievements.models import AuthorStats
from app.modules.communities.models import Community
from app.modules.contests.models import Contest, ContestEntry, ContestScope, ContestStatus
from app.modules.duels.models import (
    Duel,
    DuelMember,
    DuelStatus,
    DuelText,
    DuelVote,
    Outcome,
    Side,
    ThemeEntry,
    ThemeVote,
    WeekTheme,
)
from app.modules.duels.service import ANSWER_TIME, VOTING_TIME, _outcome
from app.modules.duels.weekly import settled_at, this_week
from app.modules.events.models import (
    Event,
    EventFavourite,
    EventPrivacy,
    EventStatus,
    EventType,
)
from app.modules.users.models import User

TABLES = (
    "public.esc_duels",
    "public.esc_duel_votes",
    "public.esc_weekly_duel_prompts",
    "public.esc_weekly_duel_entries",
    "public.esc_community_contests",
    "public.esc_contest_submissions",
    "public.esc_public_events",
    "public.esc_lit_group_events",
    "public.esc_literary_event_imports",
    "public.esc_literary_event_saves",
    "public.esc_event_interests",
)

# The administrator of the old site: the official contest and the events gathered from elsewhere are theirs.
ADMIN = uuid.UUID("5cbbb5f9-52b7-45fc-997e-7579d2270c60")

_EVENT_TYPE = {
    "slam": EventType.COMPETITION,
    "meeting": EventType.MEETUP,
    "reading": EventType.MEETUP,
    "literary": EventType.SOCIAL,
    "workshop": EventType.WORKSHOP,
}


def _id(value: str | None) -> uuid.UUID:
    return uuid.UUID(str(value))


def _when(value: str | None) -> datetime:
    found = moment(value)
    assert found is not None
    return found


async def _duels(session: AsyncSession, tables: dict[str, list[Row]], users: set[uuid.UUID]) -> Counter[str]:
    count: Counter[str] = Counter()
    known = set((await session.scalars(select(Duel.id))).all())
    votes: dict[str, list[Row]] = {}
    for row in tables["public.esc_duel_votes"]:
        votes.setdefault(str(row["duel_id"]), []).append(row)

    for row in tables["public.esc_duels"]:
        duel_id, challenger, opponent = _id(row["id"]), _id(row["challenger"]), _id(row["opponent"])
        if duel_id in known or challenger not in users or opponent not in users or challenger == opponent:
            continue
        created = _when(row["created_at"])
        status = DuelStatus.ACCEPTED if row["status"] == "active" else DuelStatus(str(row["status"]))
        starts = moment(row["starts_at"]) or created
        accepted = status == DuelStatus.ACCEPTED
        ends = (moment(row["ends_at"]) or starts + VOTING_TIME) if accepted else None
        duel = Duel(
            id=duel_id,
            challenger_id=challenger,
            opponent_id=opponent,
            theme=(row["topic"] or "Без теми")[:180],
            writing_days=1,
            status=status,
            respond_by=created + ANSWER_TIME,
            writing_close_at=starts if accepted else None,
            voting_close_at=ends,
            created_at=created,
        )
        written = 0
        texts = []
        for author, column in ((challenger, "challenger_text"), (opponent, "opponent_text")):
            body = rich_text(row[column]).strip()
            if body:
                texts.append(
                    DuelText(
                        duel_id=duel_id,
                        author_id=author,
                        title=title_of(body)[:180],
                        body=body,
                        updated_at=starts,
                    )
                )
                written += 1
        chosen: Counter[uuid.UUID] = Counter()
        ballots = []
        for vote in votes.get(str(row["id"]), []):
            voter, choice = _id(vote["voter"]), _id(vote["choice"])
            if voter in users and choice in (challenger, opponent):
                chosen[choice] += 1
                ballots.append(
                    DuelVote(
                        duel_id=duel_id,
                        voter_id=voter,
                        choice_id=choice,
                        created_at=_when(vote["created_at"]),
                    )
                )
        # The result as the new site counts it, so that the page of the duel and the totals agree.
        if ends is not None:
            duel.results_at = ends
            duel.outcome, duel.winner_id = _outcome(duel, written, dict(chosen))
        session.add(duel)
        await session.flush()
        members = [
            DuelMember(
                duel_id=duel_id,
                user_id=challenger,
                side=Side.CHALLENGER,
                accepted_at=created,
                created_at=created,
            ),
            DuelMember(
                duel_id=duel_id,
                user_id=opponent,
                side=Side.OPPONENT,
                accepted_at=starts if accepted else None,
                created_at=created + timedelta(microseconds=1),
            ),
        ]
        session.add_all([*members, *texts, *ballots])
        count["duels"] += 1
        count["duel texts"] += written
        count["duel votes"] += len(ballots)
    return count


async def _themes(session: AsyncSession, tables: dict[str, list[Row]], users: set[uuid.UUID]) -> Counter[str]:
    """The old themes of the week that somebody wrote for. Their two texts were also a duel, brought with the
    others: the votes and the result are those of the duel."""
    count: Counter[str] = Counter()
    known = set((await session.scalars(select(WeekTheme.id))).all())
    taken = {(week, title) for week, title in await session.execute(select(WeekTheme.week, WeekTheme.title))}
    duels = {duel.id: duel for duel in await session.scalars(select(Duel))}
    written: dict[str, list[Row]] = {}
    for row in tables["public.esc_weekly_duel_entries"]:
        written.setdefault(str(row["prompt_id"]), []).append(row)

    for row in tables["public.esc_weekly_duel_prompts"]:
        theme_id, week = _id(row["id"]), date.fromisoformat(str(row["week_start"]))
        title = (row["title"] or "Без теми")[:180]
        entries = [entry for entry in written.get(str(row["id"]), []) if _id(entry["user_id"]) in users]
        # The current week belongs to the new site, which has named its themes already.
        if theme_id in known or (week, title) in taken or not entries or week >= this_week():
            continue
        duel = duels.get(_id(row["duel_id"])) if row["duel_id"] else None
        if duel and duel.status == DuelStatus.ACCEPTED and duel.outcome is None:
            continue  # Not decided yet: the next run brings it.
        votes = (
            (await session.scalars(select(DuelVote).where(DuelVote.duel_id == duel.id))).all() if duel else []
        )
        chosen = Counter(vote.choice_id for vote in votes)
        outcome = Outcome(duel.outcome) if duel and duel.outcome else Outcome.NO_CONTEST
        most = max(chosen.values(), default=0)
        session.add(
            WeekTheme(
                id=theme_id,
                week=week,
                title=title,
                description=(row["description"] or "")[:500],
                results_at=duel.results_at if duel and duel.results_at else settled_at(week),
                outcome=outcome,
                duel_id=duel.id if duel else None,
                created_at=_when(row["created_at"]),
            )
        )
        await session.flush()
        authors = set()
        for entry in entries:
            author, body = _id(entry["user_id"]), rich_text(entry["poem"]).strip()
            best = outcome in (Outcome.WIN, Outcome.DRAW) and chosen[author] == most
            authors.add(author)
            session.add(
                ThemeEntry(
                    theme_id=theme_id,
                    author_id=author,
                    title=title_of(body)[:180],
                    body=body,
                    result=outcome if best else None,
                    updated_at=_when(entry["created_at"]),
                )
            )
        await session.flush()
        kept = [vote for vote in votes if vote.choice_id in authors]
        session.add_all(
            ThemeVote(
                theme_id=theme_id,
                voter_id=vote.voter_id,
                author_id=vote.choice_id,
                created_at=vote.created_at,
            )
            for vote in kept
        )
        count["weekly themes"] += 1
        count["weekly theme texts"] += len(entries)
        count["weekly theme votes"] += len(kept)
    return count


async def _contests(
    session: AsyncSession, tables: dict[str, list[Row]], users: set[uuid.UUID]
) -> Counter[str]:
    count: Counter[str] = Counter()
    known = set((await session.scalars(select(Contest.id))).all())
    for row in tables["public.esc_community_contests"]:
        contest_id, owner = _id(row["id"]), _id(row["owner_id"])
        if contest_id in known or owner not in users:
            continue
        title = row["title"] or "Без назви"
        conditions = rich_text(row["conditions"])
        topic = row["topic"]
        created = _when(row["created_at"])
        session.add(
            Contest(
                id=contest_id,
                slug=f"{slugify(title, 'konkurs', 80)}-{contest_id.hex[:6]}",
                title=title[:180],
                description="\n\n".join(part for part in (topic and f"Тема: {topic}", conditions) if part),
                curator_id=owner,
                scope=ContestScope.OFFICIAL if owner == ADMIN else ContestScope.FOLLOWERS,
                status=ContestStatus.DRAFT,
                submissions_close_at=moment(row["submissions_close_at"]),
                created_at=created,
                updated_at=created,
            )
        )
        await session.flush()
        count["contests"] += 1
        for entry in tables["public.esc_contest_submissions"]:
            author = _id(entry["author_id"])
            if entry["contest_id"] != row["id"] or author not in users:
                continue
            session.add(
                ContestEntry(
                    id=_id(entry["id"]),
                    contest_id=contest_id,
                    author_id=author,
                    title=(entry["title"] or "Без назви")[:180],
                    body=rich_text(entry["body"]),
                    created_at=_when(entry["updated_at"]),
                )
            )
            count["contest entries"] += 1
    return count


async def _events(session: AsyncSession, tables: dict[str, list[Row]], users: set[uuid.UUID]) -> Counter[str]:
    count: Counter[str] = Counter()
    events = set((await session.scalars(select(Event.id))).all())
    communities = set((await session.scalars(select(Community.id))).all())

    def add(row: Row, organizer: uuid.UUID, *, source: str = "", **values: str | uuid.UUID | None) -> None:
        event_id = _id(row["id"])
        starts = moment(row["starts_at"])
        if event_id in events or organizer not in users or starts is None:
            return
        title = row["title"] or "Без назви"
        details = rich_text(row["details"]).strip()
        ends = moment(row.get("ends_at"))
        created = _when(row["created_at"])
        category = row["category"] or ""
        session.add(
            Event(
                id=event_id,
                slug=f"{slugify(title, 'podiia', 80)}-{event_id.hex[:6]}",
                title=title[:180],
                summary=excerpt(without_addresses(details), 230),
                description="\n\n".join(part for part in (details, source) if part),
                category=category[:60],
                type=_EVENT_TYPE.get(category, EventType.OTHER),
                status=EventStatus.PUBLISHED,
                privacy=EventPrivacy.PUBLIC,
                starts_at=starts,
                ends_at=ends if ends and ends > starts else starts + timedelta(hours=2),
                organizer_id=organizer,
                created_at=created,
                updated_at=created,
                **values,
            )
        )
        events.add(event_id)
        count["events"] += 1

    for row in tables["public.esc_public_events"]:
        add(row, _id(row["creator_id"]), location=(row["location"] or "")[:300])
    for row in tables["public.esc_lit_group_events"]:
        community = _id(row["community_id"])
        add(
            row,
            _id(row["creator_id"]),
            location=(row["location"] or "")[:300],
            community_id=community if community in communities else None,
        )
    for row in tables["public.esc_literary_event_imports"]:
        address = row["event_url"] or row["source_url"] or ""
        place = ", ".join(part for part in (row["city"], row["location"]) if part)
        add(
            row,
            ADMIN,
            source=f"Джерело: [{row['source_name'] or 'сайт події'}]({address})" if address else "",
            location=place[:300],
        )
    await session.flush()

    saved = [(r["event_id"], r) for r in tables["public.esc_literary_event_saves"]]
    saved += [(r["public_event_id"] or r["group_event_id"], r) for r in tables["public.esc_event_interests"]]
    for event, row in saved:
        if not event or _id(event) not in events or _id(row["user_id"]) not in users:
            continue
        added = await session.execute(
            insert(EventFavourite)
            .values(event_id=_id(event), user_id=_id(row["user_id"]), created_at=_when(row["created_at"]))
            .on_conflict_do_nothing()
            .returning(EventFavourite.event_id)
        )
        count["saved events"] += len(added.all())
    return count


async def load(
    session: AsyncSession, tables: dict[str, list[Row]], *, only_duels: bool = False
) -> Counter[str]:
    """Writes into the session. The caller commits or rolls back."""
    users = set((await session.scalars(select(User.id))).all())
    count = await _duels(session, tables, users)
    await session.flush()
    count += await _themes(session, tables, users)
    if not only_duels:
        count += await _contests(session, tables, users)
        count += await _events(session, tables, users)
    await session.flush()
    if count["duels"]:
        # Totals counted before the duels arrived are counted again when next looked at.
        await session.execute(update(AuthorStats).values(counted_on=None))
    return count
