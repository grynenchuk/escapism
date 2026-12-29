"""Brings the data of the old site, from a dump, into the new database.

    python -m app.legacy_import <dump.gz>            count what would be written, change nothing
    python -m app.legacy_import <dump.gz> --apply    write
    python -m app.legacy_import <dump.gz> --only-duels [--apply]    duels and themes of the week alone
    python -m app.legacy_import <dump.gz> --only-purchases [--apply]    Premium, badges and unused credits

The dump is only read: no PostgreSQL server for it is needed. Accounts keep their UUID and their Google
identity, so people sign in as before. Weekly achievements become ordinary ones, earned once, on the date
they were first earned. Running it again adds only what is missing, so a message deleted on the new site comes
back; `--only-duels` touches nothing else. Group chats, attached files and what the new site has no place for
stay behind.
"""

import argparse
import asyncio
import re
import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app import legacy_activities, legacy_content, legacy_purchases
from app.core.config import get_settings
from app.core.text import slugify
from app.infrastructure.database import Database
from app.legacy_dump import Row, lines, moment, picture, read_tables, rich_text
from app.modules.achievements.models import Achievement, Rarity, UserAchievement
from app.modules.chatroom.models import Channel, ChatroomMessage, ChatroomReaction
from app.modules.media import service as media_service
from app.modules.media.models import MediaPurpose
from app.modules.social.models import MessageReactionKind
from app.modules.titles import service as titles
from app.modules.users import service as users
from app.modules.users.links import web_link
from app.modules.users.models import LegalConsent, LegalDocument, Profile, Role, User, UserRole

# Those who built Escapism, by the account they had on the old site: волден and Bright.
CREATORS = (
    uuid.UUID("5cbbb5f9-52b7-45fc-997e-7579d2270c60"),
    uuid.UUID("b25b058b-7197-437b-93ae-4521ba650639"),
)

TABLES = (
    "auth.users",
    "auth.identities",
    "public.esc_public_profiles",
    "public.esc_share_links",
    "public.esc_legal_consents",
    "public.esc_achievement_defs",
    "public.esc_achievement_awards",
    "public.esc_shared_chat",
    "public.esc_chat_reactions",
)

# Old activities that the new platform counts in the same way. An achievement for any other activity is kept
# with its holders but switched off: nothing here could ever give it.
_METRICS = {
    "poem": "poems",
    "poems": "poems",
    "duel": "duels",
    "duels": "duels",
    "duel_wins": "duel_wins",
    "contest": "contests",
    "contests": "contests",
    "contest_wins": "wins",
    "event": "events_joined",
    "events": "events_joined",
}
_CATEGORIES = {
    "poem": "poetry",
    "poems": "poetry",
    "week_topic": "poetry",
    "article": "prose",
    "articles": "prose",
    "chapter": "prose",
    "character": "prose",
    "manuscript": "prose",
    "manuscripts": "prose",
}
_ICONS = {
    "book": "book",
    "article": "scroll",
    "people": "users",
    "trophy": "trophy",
    "mafia": "users",
    "✎": "feather",
    "❧": "feather",
    "⚔": "flame",
    "♜": "trophy",
    "✳": "users",
    "♧": "users",
    "♡": "star",
    "☆": "star",
    "✦": "star",
    "✧": "star",
    "◇": "calendar",
}


def _rarity(reward: int) -> Rarity:
    for least, rarity in ((400, Rarity.LEGENDARY), (250, Rarity.EPIC), (150, Rarity.RARE)):
        if reward >= least:
            return rarity
    return Rarity.UNCOMMON if reward >= 100 else Rarity.COMMON


def achievement_values(row: Row) -> dict[str, Any]:
    activity, kind = str(row["activity"]), row["kind"]
    metric = _METRICS.get(activity)
    description = str(row["description"])
    if kind == "weekly":
        # It is earned once now, so "this week" would mislead.
        description = description.replace(" цього тижня", "").replace(" за тиждень", "")
    return {
        "code": str(row["id"]),
        "title": str(row["title"]),
        "description": description,
        "category": _CATEGORIES.get(activity, "community"),
        "icon": _ICONS.get(str(row["icon"]), "feather"),
        "rarity": _rarity(int(str(row["reward"]))),
        "conditions": [{"metric": metric, "threshold": int(str(row["target"]))}] if metric else [],
        "position": 1000 + int(str(row["sort_order"])) + (0 if kind == "weekly" else 100),
        "is_active": metric is not None and kind != "retired",
        "archived_at": datetime.now(UTC) if kind == "retired" else None,
    }


def first_earned(rows: Iterable[Row]) -> dict[tuple[str, str], datetime]:
    """(user, achievement code) to the first time it was earned."""
    earned: dict[tuple[str, str], datetime] = {}
    for row in rows:
        key, at = (str(row["user_id"]), str(row["achievement_id"])), moment(row["awarded_at"])
        assert at is not None
        earned[key] = min(at, earned.get(key, at))
    return earned


@dataclass
class Summary:
    accounts: int = 0
    creators: int = 0
    accounts_skipped: int = 0
    achievements: int = 0
    achievements_active: int = 0
    earned: int = 0
    messages: int = 0
    reactions: int = 0
    photos: int = 0
    photos_skipped: int = 0
    bios: int = 0


def _slugs(tables: dict[str, list[Row]]) -> dict[str, str]:
    return {
        str(row["target_id"]): str(row["slug"])
        for row in tables["public.esc_share_links"]
        if row["kind"] == "author"
    }


async def _accounts(session: AsyncSession, tables: dict[str, list[Row]], summary: Summary) -> None:
    subjects = {
        row["user_id"]: row["provider_id"] for row in tables["auth.identities"] if row["provider"] == "google"
    }
    profiles = {row["user_id"]: row for row in tables["public.esc_public_profiles"]}
    links = _slugs(tables)
    consents: dict[str | None, list[Row]] = {}
    for row in tables["public.esc_legal_consents"]:
        consents.setdefault(row["user_id"], []).append(row)

    known = set((await session.scalars(select(User.id))).all())
    emails = {email.lower() for email in (await session.scalars(select(User.email))).all()}
    slugs = set((await session.scalars(select(Profile.slug))).all())

    for row in tables["auth.users"]:
        legacy_id, email = str(row["id"]), (row["email"] or "").strip()
        if uuid.UUID(legacy_id) in known or row.get("deleted_at") or not email or email.lower() in emails:
            summary.accounts_skipped += 1
            continue
        profile = profiles.get(legacy_id, {})
        # An account that never filled in a profile is named as its owner is at Google.
        metadata = re.search(r'"(?:full_name|name)": "([^"\\]+)"', row.get("raw_user_meta_data") or "")
        alias = (
            (profile.get("alias") or profile.get("name") or "").strip()
            or (metadata[1].strip() if metadata else "")
            or "Читач"
        )[:60]
        base = links.get(legacy_id) or slugify(alias, "avtor", limit=80)
        slug, number = base, 2
        while slug in slugs:
            slug, number = f"{base}-{number}", number + 1
        slugs.add(slug)
        emails.add(email.lower())

        created = moment(row["created_at"]) or datetime.now(UTC)
        public = profile.get("is_public") == "t"
        user = User(
            id=uuid.UUID(legacy_id),
            email=email,
            email_verified_at=moment(row["email_confirmed_at"]),
            google_sub=subjects.get(legacy_id),
            created_at=created,
            last_seen_at=moment(row["last_sign_in_at"]),
        )
        user.profile = Profile(alias=alias, slug=slug, is_public=public, created_at=created)
        roles = [Role.READER, Role.AUTHOR] if public else [Role.READER]
        user.role_rows = [UserRole(role=role) for role in roles]
        session.add(user)
        await session.flush()
        for consent in consents.get(legacy_id, []):
            if consent["document"] in set(LegalDocument):
                session.add(
                    LegalConsent(
                        user_id=user.id,
                        document=str(consent["document"]),
                        version=str(consent["version"]),
                        accepted_at=moment(consent["accepted_at"]),
                    )
                )
        summary.accounts += 1


async def _achievements(session: AsyncSession, tables: dict[str, list[Row]], summary: Summary) -> None:
    codes = {code: key for key, code in await session.execute(select(Achievement.id, Achievement.code))}
    for row in tables["public.esc_achievement_defs"]:
        if str(row["id"]) in codes:
            continue
        values = achievement_values(row)
        achievement = Achievement(id=uuid.uuid4(), **values)
        session.add(achievement)
        codes[achievement.code] = achievement.id
        summary.achievements += 1
        summary.achievements_active += values["is_active"]
    await session.flush()

    users = set((await session.scalars(select(User.id))).all())
    # History, not news: written directly, so nobody is notified about old achievements.
    for (user_id, code), since in first_earned(tables["public.esc_achievement_awards"]).items():
        if uuid.UUID(user_id) not in users or code not in codes:
            continue
        added = await session.execute(
            insert(UserAchievement)
            .values(user_id=uuid.UUID(user_id), achievement_id=codes[code], earned_at=since)
            .on_conflict_do_nothing()
            .returning(UserAchievement.user_id)
        )
        summary.earned += len(added.all())


async def _chat(session: AsyncSession, tables: dict[str, list[Row]], summary: Summary) -> None:
    """The old site had one common room: it becomes the general channel."""
    users = set((await session.scalars(select(User.id))).all())
    known = set((await session.scalars(select(ChatroomMessage.id))).all())
    replies: list[tuple[uuid.UUID, uuid.UUID]] = []
    for row in tables["public.esc_shared_chat"]:
        message_id, sender = uuid.UUID(str(row["id"])), uuid.UUID(str(row["author_id"]))
        if message_id in known or sender not in users:
            continue
        session.add(
            ChatroomMessage(
                id=message_id,
                channel=Channel.GENERAL,
                sender_id=sender,
                body=rich_text(row["body"]),
                created_at=moment(row["created_at"]),
                edited_at=moment(row["edited_at"]),
            )
        )
        known.add(message_id)
        if row["reply_to"]:
            replies.append((message_id, uuid.UUID(row["reply_to"])))
        summary.messages += 1
    await session.flush()
    # Linked once all are there, whatever order the dump keeps them in.
    for message_id, answered in replies:
        if answered in known:
            await session.execute(
                update(ChatroomMessage).where(ChatroomMessage.id == message_id).values(reply_to_id=answered)
            )

    for row in tables["public.esc_chat_reactions"]:
        message_id, voter = uuid.UUID(str(row["message_id"])), uuid.UUID(str(row["voter_id"]))
        # The new chat has no "dislike".
        if row["liked"] != "t" or message_id not in known or voter not in users:
            continue
        added = await session.execute(
            insert(ChatroomReaction)
            .values(message_id=message_id, user_id=voter, kind=MessageReactionKind.LIKE)
            .on_conflict_do_nothing()
            .returning(ChatroomReaction.user_id)
        )
        summary.reactions += len(added.all())


async def _profiles(session: AsyncSession, tables: dict[str, list[Row]], summary: Summary) -> None:
    """Photos and "about me". Only what is still empty is filled, so what people changed here stays."""
    found = {profile.user_id: profile for profile in await session.scalars(select(Profile))}
    for row in tables["public.esc_public_profiles"]:
        profile = found.get(uuid.UUID(str(row["user_id"])))
        if profile is None:
            continue
        story = (row["story"] or "").strip()
        if story and not profile.bio:
            profile.bio = story[:600]
            summary.bios += 1
        link = web_link(row.get("social") or "")
        if link and not profile.social_url:
            profile.social_url = link
        if not row["photo"] or profile.photo_id is not None:
            continue
        photo = picture(row["photo"])
        if photo is None:
            summary.photos_skipped += 1
            continue
        media = await media_service.store(
            session, profile.user_id, MediaPurpose.PROFILE_PHOTO, photo[0], photo[1]
        )
        profile.photo_id = media.id
        profile.appearance = {**(profile.appearance or {}), "photo": str(media.id)}
        summary.photos += 1
    await session.flush()


async def _creators(session: AsyncSession, summary: Summary) -> None:
    for user_id in CREATORS:
        user = await users.get(session, user_id)
        if user and await titles.give_creator_mark(
            session, user, "За внесок у створення Escapism", again=False
        ):
            summary.creators += 1


async def load(session: AsyncSession, tables: dict[str, list[Row]]) -> Summary:
    """Writes into the session. The caller commits or rolls back."""
    summary = Summary()
    await _accounts(session, tables, summary)
    await _profiles(session, tables, summary)
    await _creators(session, summary)
    await _achievements(session, tables, summary)
    await _chat(session, tables, summary)
    return summary


async def run_duels(path: str, apply: bool) -> None:
    tables = read_tables(lines(path), legacy_activities.TABLES)
    if not tables["public.esc_duels"]:
        raise SystemExit("This does not look like a dump of the old site: it has no duels.")
    database = Database(get_settings().database_url, pool_size=1)
    try:
        async with database.session() as session:
            count = await legacy_activities.load(session, tables, only_duels=True)
            await (session.commit() if apply else session.rollback())
    finally:
        await database.close()
    print("".join(f"{name}: {number}\n" for name, number in count.items()) or "Nothing is missing.\n", end="")
    print("Written." if apply else "Nothing written; add --apply to write.")


async def run_purchases(path: str, apply: bool) -> None:
    tables = read_tables(lines(path), legacy_purchases.TABLES)
    if not tables["public.esc_premium_memberships"]:
        raise SystemExit("This does not look like a dump of the old site: nobody has Premium in it.")
    database = Database(get_settings().database_url, pool_size=1)
    try:
        async with database.session() as session:
            count = await legacy_purchases.load(session, tables)
            await (session.commit() if apply else session.rollback())
    finally:
        await database.close()
    print("".join(f"{name}: {number}\n" for name, number in count.items()) or "Nothing is missing.\n", end="")
    print("Written." if apply else "Nothing written; add --apply to write.")


async def run(path: str, apply: bool) -> None:
    names = TABLES + legacy_content.TABLES + legacy_activities.TABLES + legacy_purchases.TABLES
    tables = read_tables(lines(path), names)
    missing = [name for name in TABLES if not tables[name]]
    missing += legacy_content.missing(tables)
    if "auth.users" in missing or "public.esc_achievement_defs" in missing:
        raise SystemExit(f"This does not look like a dump of the old site. Empty: {', '.join(missing)}")
    settings = get_settings()
    database = Database(settings.database_url, pool_size=1)
    try:
        async with database.session() as session:
            summary = await load(session, tables)
            # Covers are files: a count without writing leaves none behind.
            media_dir = settings.media_dir if apply else Path("/tmp/legacy-media")
            content = await legacy_content.load(session, tables, media_dir)
            content += await legacy_activities.load(session, tables)
            content += await legacy_purchases.load(session, tables)
            await (session.commit() if apply else session.rollback())
    finally:
        await database.close()
    print(
        f"accounts: {summary.accounts} (skipped {summary.accounts_skipped})\n"
        f"achievements: {summary.achievements} (can be earned: {summary.achievements_active})\n"
        f"earned: {summary.earned}\n"
        f"creators' marks: {summary.creators}\n"
        f"photos: {summary.photos} (skipped {summary.photos_skipped}), about me: {summary.bios}\n"
        f"chat messages: {summary.messages}, reactions: {summary.reactions}\n"
        + "".join(f"{name}: {number}\n" for name, number in content.items())
        + ("Written." if apply else "Nothing written; add --apply to write.")
    )


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.legacy_import", description=__doc__.split("\n")[0])
    parser.add_argument("dump", help="the .gz dump of the old database")
    parser.add_argument("--apply", action="store_true", help="write; without it only count")
    parser.add_argument("--only-duels", action="store_true", help="only duels and the themes of the week")
    parser.add_argument(
        "--only-purchases", action="store_true", help="only Premium, badges and unused credits"
    )
    arguments = parser.parse_args()
    chosen = run_duels if arguments.only_duels else run_purchases if arguments.only_purchases else run
    asyncio.run(chosen(arguments.dump, arguments.apply))


if __name__ == "__main__":
    main()
