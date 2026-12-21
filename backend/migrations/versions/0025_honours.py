"""Author honours: statistics, achievements, awards, titles, certificates and confirmed contest results.

`contest_awards` moves into `awards`; downgrading copies the prize places back.
"""

import uuid
from typing import Any

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0025"
down_revision = "0024"
branch_labels = None
depends_on = None

S = "app"

# code, title, description, category, icon, rarity, conditions
_A = list[tuple[str, str, str, str, str, str, dict[str, int]]]


def _series(prefix: str, metric: str, category: str, icon: str, steps: list[tuple[int, str, str, str]]) -> _A:
    return [
        (f"{prefix}_{goal}", title, text, category, icon, rarity, {metric: goal})
        for goal, title, text, rarity in steps
    ]


ACHIEVEMENTS: _A = [
    ("first_poem", "Перший вірш", "Опублікуй перший вірш.", "creativity", "feather", "common", {"poems": 1}),
    ("first_prose", "Перша проза", "Опублікуй перший прозовий твір.", "prose", "book", "common", {"prose": 1}),  # noqa: E501
    *_series("works", "works", "creativity", "scroll", [
        (10, "Десять творів", "Опублікуй 10 творів.", "common"),
        (50, "Пів сотні", "Опублікуй 50 творів.", "uncommon"),
        (100, "Сотня творів", "Опублікуй 100 творів.", "rare"),
        (500, "Власна бібліотека", "Опублікуй 500 творів.", "legendary"),
    ]),
    *_series("words", "words", "words", "feather", [
        (1_000, "Перша тисяча", "Напиши 1 000 слів.", "common"),
        (5_000, "Розгін пера", "Напиши 5 000 слів.", "common"),
        (10_000, "Майстер слова", "Напиши 10 000 слів.", "uncommon"),
        (50_000, "Роман завдовжки", "Напиши 50 000 слів.", "rare"),
        (100_000, "Сто тисяч слів", "Напиши 100 000 слів.", "rare"),
        (500_000, "Пів мільйона", "Напиши 500 000 слів.", "legendary"),
    ]),
    *_series("poems", "poems", "poetry", "feather", [
        (10, "Поетичний зошит", "Опублікуй 10 віршів.", "common"),
        (50, "Збірка", "Опублікуй 50 віршів.", "uncommon"),
        (100, "Сто віршів", "Опублікуй 100 віршів.", "rare"),
        (500, "Поетичний спадок", "Опублікуй 500 віршів.", "legendary"),
    ]),
    *_series("prose", "prose", "prose", "book", [
        (10, "Оповідач", "Опублікуй 10 прозових творів.", "uncommon"),
        (50, "Прозаїк", "Опублікуй 50 прозових творів.", "rare"),
        (100, "Літописець", "Опублікуй 100 прозових творів.", "legendary"),
    ]),
    *_series("days", "active_days", "regularity", "flame", [
        (7, "Тиждень творчості", "Публікуй твори у 7 різних днів.", "common"),
        (30, "Місяць творчості", "30 днів творчої активності.", "uncommon"),
        (100, "Сто днів із пером", "100 днів творчої активності.", "rare"),
        (365, "Рік натхнення", "365 днів творчої активності.", "legendary"),
    ]),
    *_series("contests", "contests", "community", "trophy", [
        (1, "Перший конкурс", "Візьми участь у конкурсі.", "common"),
        (5, "Завсідник турнірів", "Візьми участь у 5 конкурсах.", "uncommon"),
        (10, "Ветеран конкурсів", "Візьми участь у 10 конкурсах.", "rare"),
    ]),
    (
        "first_project", "Спільна справа", "Опублікуй допис у спільноті чи події.",
        "community", "users", "common", {"project_posts": 1},
    ),
    (
        "initiatives_10", "Душа спільноти", "10 участей у подіях і дописів у спільнотах.",
        "community", "users", "uncommon", {"initiatives": 10},
    ),
    *_series("years", "years", "journey", "calendar", [
        (1, "Перший рік", "Рік на платформі.", "common"),
        (3, "Три роки разом", "Три роки на платформі.", "uncommon"),
        (5, "Пʼять років разом", "Пʼять років на платформі.", "rare"),
    ]),
    (
        "legacy", "Творча спадщина", "50 творів і 50 000 слів.",
        "journey", "library", "legendary", {"works": 50, "words": 50_000},
    ),
]  # fmt: skip

# code, name, description, kind, priority, conditions, duration in days
TITLES: list[tuple[str, str, str, str, int, dict[str, int], int | None]] = [
    ("first_lines", "Перші рядки", "Перший твір побачив світ.", "rank", 10, {"works": 1}, None),
    ("beginner", "Автор-початківець", "Три твори й перша тисяча слів.", "rank", 20,
     {"works": 3, "words": 1_000}, None),
    ("active", "Активний автор", "Пише регулярно.", "rank", 30, {"works": 10, "active_days": 7}, None),
    ("seasoned", "Досвідчений автор", "Має за плечима вагомий доробок.", "rank", 40,
     {"works": 30, "words": 15_000}, None),
    ("word_master", "Майстер слова", "Слово слухається.", "rank", 50,
     {"works": 75, "words": 50_000, "active_days": 60}, None),
    ("literary_master", "Літературний майстер", "Зрілий і великий доробок.", "rank", 60,
     {"works": 150, "words": 150_000, "active_days": 180}, None),
    ("legend", "Літературна легенда", "Спадщина, яку памʼятатимуть.", "rank", 90,
     {"works": 500, "words": 500_000, "active_days": 365, "wins": 3}, None),
    ("laureate", "Лауреат", "Переміг у літературному конкурсі.", "status", 70, {"wins": 1}, None),
    ("honorary_member", "Почесний член спільноти", "За внесок у літературну спільноту.", "honorary", 75,
     {}, None),
    ("recognized", "Визнаний автор", "Відзначений редакцією Escapism.", "honorary", 80, {}, None),
    ("author_of_month", "Автор місяця", "Відзнака на один місяць.", "status", 85, {}, 30),
]  # fmt: skip

TEMPLATES = [
    ("winner", "Диплом", "переможця літературного конкурсу"),
    ("place", "Диплом", "за призове місце в літературному конкурсі"),
    ("finalist", "Диплом", "фіналіста літературного конкурсу"),
    ("participant", "Сертифікат", "учасника літературного конкурсу"),
    ("jury", "Відзнака", "спеціальна відзнака"),
    ("honour", "Почесна грамота", "за заслуги перед літературною спільнотою"),
    ("achievement", "Сертифікат", "за літературне досягнення"),
]


def _now(name: str) -> sa.Column[Any]:
    return sa.Column(name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def _when(name: str) -> sa.Column[Any]:
    return sa.Column(name, sa.DateTime(timezone=True))


def _text(name: str, length: int, default: str | None = None) -> sa.Column[Any]:
    return sa.Column(name, sa.String(length), server_default=default, nullable=False)


def _bool(name: str, default: str) -> sa.Column[Any]:
    return sa.Column(name, sa.Boolean(), server_default=sa.text(default), nullable=False)


def _json(name: str, default: str | None = None) -> sa.Column[Any]:
    return sa.Column(name, JSONB, server_default=sa.text(default) if default else None, nullable=False)


def _fk(table: str, column: str, target: str, ondelete: str, key: str = "id") -> sa.ForeignKeyConstraint:
    name = op.f(f"fk_{table}_{column}_{target}")
    return sa.ForeignKeyConstraint([column], [f"{S}.{target}.{key}"], name=name, ondelete=ondelete)


def _pk(table: str, *columns: str) -> sa.PrimaryKeyConstraint:
    return sa.PrimaryKeyConstraint(*columns, name=op.f(f"pk_{table}"))


def _check(table: str, name: str, text: str) -> sa.CheckConstraint:
    return sa.CheckConstraint(text, name=op.f(f"ck_{table}_{name}"))


def _index(table: str, *columns: str) -> None:
    op.create_index(op.f(f"ix_{table}_{columns[0]}"), table, list(columns), schema=S)


def upgrade() -> None:
    op.create_table(
        "author_works",
        sa.Column("work_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        _text("kind", 10),
        sa.Column("words", sa.Integer(), server_default="0", nullable=False),
        _text("content_hash", 64),
        _text("state", 10),
        sa.Column("first_published_at", sa.DateTime(timezone=True), nullable=False),
        _check("author_works", "kind", "kind in ('poetry', 'prose', 'other')"),
        _check("author_works", "state", "state in ('published', 'draft', 'deleted')"),
        _fk("author_works", "user_id", "users", "CASCADE"),
        _pk("author_works", "work_id"),
        schema=S,
    )
    op.create_index("ix_author_works_user", "author_works", ["user_id", "state"], schema=S)
    op.create_table(
        "author_days",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        _fk("author_days", "user_id", "users", "CASCADE"),
        _pk("author_days", "user_id", "day"),
        schema=S,
    )
    op.create_table(
        "author_stats",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        _json("metrics", "'{}'"),
        _bool("hide_locked", "false"),
        sa.Column("counted_on", sa.Date()),
        _fk("author_stats", "user_id", "users", "CASCADE"),
        _pk("author_stats", "user_id"),
        schema=S,
    )
    achievements = op.create_table(
        "achievements",
        sa.Column("id", sa.Uuid(), nullable=False),
        _text("code", 60),
        _text("title", 120),
        _text("description", 400, ""),
        _text("category", 40),
        _text("icon", 20, "feather"),
        _text("rarity", 10, "common"),
        _json("conditions"),
        sa.Column("position", sa.Integer(), server_default="0", nullable=False),
        _bool("is_active", "true"),
        _when("archived_at"),
        _now("created_at"),
        _check("achievements", "rarity", "rarity in ('common', 'uncommon', 'rare', 'legendary')"),
        _pk("achievements", "id"),
        sa.UniqueConstraint("code", name=op.f("uq_achievements_code")),
        schema=S,
    )
    op.create_table(
        "user_achievements",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("achievement_id", sa.Uuid(), nullable=False),
        _now("earned_at"),
        _when("revoked_at"),
        sa.Column("revoke_reason", sa.String(500)),
        _fk("user_achievements", "user_id", "users", "CASCADE"),
        _fk("user_achievements", "achievement_id", "achievements", "RESTRICT"),
        _pk("user_achievements", "user_id", "achievement_id"),
        schema=S,
    )
    _index("user_achievements", "achievement_id")
    op.create_table(
        "awards",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        _text("kind", 20),
        _text("title", 180),
        _text("description", 1000, ""),
        sa.Column("contest_id", sa.Uuid()),
        _text("contest_title", 180, ""),
        _text("entry_title", 180, ""),
        _text("nomination", 120, ""),
        sa.Column("place", sa.Integer()),
        sa.Column("points", sa.Integer()),
        _text("issuer", 180),
        _text("note", 1000, ""),
        _bool("counts", "true"),
        _text("status", 10, "confirmed"),
        _text("dedupe_key", 300),
        sa.Column("created_by", sa.Uuid()),
        _now("created_at"),
        _when("revoked_at"),
        sa.Column("revoke_reason", sa.String(500)),
        _check(
            "awards",
            "kind",
            "kind in ('place', 'finalist', 'participant', 'jury', 'audience', 'debut', 'discovery', "
            "'contribution', 'laureate')",
        ),
        _check("awards", "status", "status in ('confirmed', 'revoked')"),
        _check("awards", "place_of_kind", "(kind = 'place') = (place is not null)"),
        _check("awards", "place", "place between 1 and 100"),
        _fk("awards", "user_id", "users", "CASCADE"),
        _fk("awards", "contest_id", "contests", "SET NULL"),
        _fk("awards", "created_by", "users", "SET NULL"),
        _pk("awards", "id"),
        schema=S,
    )
    _index("awards", "user_id")
    _index("awards", "contest_id")
    _index("awards", "created_by")
    op.create_index(
        "uq_awards_active",
        "awards",
        ["dedupe_key"],
        unique=True,
        schema=S,
        postgresql_where=sa.text("status = 'confirmed'"),
    )
    titles = op.create_table(
        "titles",
        sa.Column("id", sa.Uuid(), nullable=False),
        _text("code", 60),
        _text("name", 120),
        _text("description", 400, ""),
        _text("kind", 10),
        sa.Column("priority", sa.Integer(), server_default="0", nullable=False),
        _json("conditions", "'[]'"),
        sa.Column("duration_days", sa.Integer()),
        _bool("is_active", "true"),
        _now("created_at"),
        _check("titles", "kind", "kind in ('rank', 'honorary', 'status')"),
        _check("titles", "duration", "duration_days > 0"),
        _pk("titles", "id"),
        sa.UniqueConstraint("code", name=op.f("uq_titles_code")),
        schema=S,
    )
    op.create_table(
        "user_titles",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("title_id", sa.Uuid(), nullable=False),
        _now("granted_at"),
        sa.Column("granted_by", sa.Uuid()),
        _text("reason", 500, ""),
        _when("expires_at"),
        _bool("is_primary", "false"),
        _when("revoked_at"),
        sa.Column("revoke_reason", sa.String(500)),
        _fk("user_titles", "user_id", "users", "CASCADE"),
        _fk("user_titles", "title_id", "titles", "RESTRICT"),
        _fk("user_titles", "granted_by", "users", "SET NULL"),
        _pk("user_titles", "id"),
        schema=S,
    )
    _index("user_titles", "user_id")
    _index("user_titles", "title_id")
    _index("user_titles", "granted_by")
    op.create_index(
        "uq_user_titles_primary",
        "user_titles",
        ["user_id"],
        unique=True,
        schema=S,
        postgresql_where=sa.text("is_primary"),
    )
    templates = op.create_table(
        "certificate_templates",
        _text("kind", 20),
        _text("heading", 60),
        _text("line", 200),
        _text("signer_name", 120, ""),
        _text("signer_title", 120, ""),
        _text("accent", 7, "#70434c"),
        _check(
            "certificate_templates",
            "kind",
            "kind in ('winner', 'place', 'finalist', 'participant', 'jury', 'honour', 'achievement')",
        ),
        _pk("certificate_templates", "kind"),
        schema=S,
    )
    op.create_table(
        "certificates",
        sa.Column("id", sa.Uuid(), nullable=False),
        _text("number", 30),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        _text("template", 20),
        _text("source", 100),
        _json("data"),
        _text("status", 10, "issued"),
        sa.Column("revoke_reason", sa.String(500)),
        sa.Column("replaced_by", sa.String(30)),
        sa.Column("issued_by", sa.Uuid()),
        _now("issued_at"),
        _check("certificates", "status", "status in ('issued', 'superseded', 'revoked')"),
        _fk("certificates", "user_id", "users", "CASCADE"),
        _fk("certificates", "issued_by", "users", "SET NULL"),
        _pk("certificates", "id"),
        sa.UniqueConstraint("number", name=op.f("uq_certificates_number")),
        schema=S,
    )
    _index("certificates", "user_id")
    _index("certificates", "issued_by")
    op.create_index(
        "uq_certificates_source",
        "certificates",
        ["source"],
        unique=True,
        schema=S,
        postgresql_where=sa.text("status = 'issued'"),
    )
    op.add_column("contests", sa.Column("results_confirmed_at", sa.DateTime(timezone=True)), schema=S)
    op.create_table(
        "contest_decisions",
        sa.Column("contest_id", sa.Uuid(), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        _text("actor_label", 320),
        _text("reason", 500, ""),
        _json("decisions"),
        _now("created_at"),
        _fk("contest_decisions", "contest_id", "contests", "CASCADE"),
        _pk("contest_decisions", "contest_id", "revision"),
        schema=S,
    )

    def rules(conditions: dict[str, int]) -> list[dict[str, Any]]:
        return [{"metric": metric, "threshold": goal} for metric, goal in conditions.items()]

    op.bulk_insert(
        achievements,
        [
            {
                "id": uuid.uuid4(),
                "code": code,
                "title": title,
                "description": text,
                "category": category,
                "icon": icon,
                "rarity": rarity,
                "conditions": rules(conditions),
                "position": position,
            }
            for position, (code, title, text, category, icon, rarity, conditions) in enumerate(ACHIEVEMENTS)
        ],
    )
    op.bulk_insert(
        titles,
        [
            {
                "id": uuid.uuid4(),
                "code": code,
                "name": name,
                "description": text,
                "kind": kind,
                "priority": priority,
                "conditions": rules(conditions),
                "duration_days": days,
            }
            for code, name, text, kind, priority, conditions, days in TITLES
        ],
    )
    op.bulk_insert(templates, [{"kind": k, "heading": h, "line": line} for k, h, line in TEMPLATES])

    op.execute(
        f"""
        insert into {S}.awards (id, user_id, kind, title, contest_id, contest_title, entry_title, place,
                                points, issuer, dedupe_key, created_at)
        select a.id, a.user_id, 'place', a.place || ' місце', a.contest_id, a.contest_title,
               a.entry_title, a.place, a.points, coalesce(p.alias, 'Escapism'),
               'contest:' || coalesce(a.contest_id::text, a.id::text) || ':' || a.user_id || ':place:'
                   || a.place || '::' || a.entry_title,
               a.created_at
        from {S}.contest_awards a
        left join {S}.contests c on c.id = a.contest_id
        left join {S}.profiles p on p.user_id = c.curator_id
        """
    )
    op.drop_table("contest_awards", schema=S)


def downgrade() -> None:
    op.drop_column("contests", "results_confirmed_at", schema=S)
    op.create_table(
        "contest_awards",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("contest_id", sa.Uuid()),
        _text("contest_title", 180),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        _text("entry_title", 180),
        sa.Column("place", sa.Integer(), nullable=False),
        sa.Column("points", sa.Integer(), nullable=False),
        _now("created_at"),
        _check("contest_awards", "place", "place between 1 and 3"),
        _fk("contest_awards", "contest_id", "contests", "SET NULL"),
        _fk("contest_awards", "user_id", "users", "CASCADE"),
        _pk("contest_awards", "id"),
        sa.UniqueConstraint(
            "contest_id", "user_id", "entry_title", name=op.f("uq_contest_awards_contest_id")
        ),
        schema=S,
    )
    _index("contest_awards", "user_id")
    op.execute(
        f"""
        insert into {S}.contest_awards (id, contest_id, contest_title, user_id, entry_title, place, points,
                                        created_at)
        select id, contest_id, contest_title, user_id, entry_title, place, coalesce(points, 0), created_at
        from {S}.awards
        where kind = 'place' and place <= 3 and status = 'confirmed' and contest_title <> ''
        on conflict do nothing
        """
    )
    for table in (
        "contest_decisions",
        "certificates",
        "certificate_templates",
        "user_titles",
        "titles",
        "awards",
        "user_achievements",
        "achievements",
        "author_stats",
        "author_days",
        "author_works",
    ):
        op.drop_table(table, schema=S)
