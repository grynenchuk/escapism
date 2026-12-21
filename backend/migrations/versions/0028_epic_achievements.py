"""Epic achievements, and for every achievement a few words on what it means.

Revision ID: 0028
Revises: 0027
"""

import json
import uuid

import sqlalchemy as sa
from alembic import op

revision = "0028"
down_revision = "0027"
branch_labels = None
depends_on = None

S = "app"
OLD = "rarity in ('common', 'uncommon', 'rare', 'legendary')"
NEW = "rarity in ('common', 'uncommon', 'rare', 'epic', 'legendary')"

MEANINGS = {
    "first_poem": "Початок поетичного шляху: перші твої рядки прочитали інші.",
    "first_prose": "Перша історія, розказана вголос. Звідси починається прозаїк.",
    "works_10": "Ти вже не пробуєш, а пишеш: у тебе зʼявився власний доробок.",
    "works_50": "Пів сотні творів показують, що письмо стало звичкою.",
    "works_100": "Сотня творів — доробок, у якому видно власний голос.",
    "works_500": "Ціла бібліотека, написана однією людиною.",
    "words_1000": "Перша тисяча слів: найважчий крок уже зроблено.",
    "words_5000": "Перо розігналося: це обсяг великого оповідання.",
    "words_10000": "Обсяг повісті. Ти вмієш триматися теми надовго.",
    "words_50000": "Стільки слів у справжньому романі.",
    "words_100000": "Сто тисяч слів — це роки уваги до мови.",
    "words_500000": "Пів мільйона слів пишуть ті, хто не уявляє себе без письма.",
    "poems_10": "Віршів набралося на невеликий зошит.",
    "poems_50": "Це вже повноцінна поетична збірка.",
    "poems_100": "Сто віршів: видно теми, до яких ти повертаєшся.",
    "poems_500": "Поетичний спадок, який можна читати роками.",
    "prose_10": "Ти вмієш розповідати: десять завершених історій.",
    "prose_50": "Пʼятдесят прозових творів — ремесло, а не випадок.",
    "prose_100": "Літопис власних світів і людей.",
    "days_7": "Сім різних днів із новими творами: ти повертаєшся до письма.",
    "days_30": "Місяць творчих днів. Натхнення вже має розклад.",
    "days_100": "Сто днів із пером: письмо стало частиною життя.",
    "days_365": "Цілий рік творчих днів.",
    "contests_1": "Ти показав свій текст на суд читачів.",
    "contests_5": "Конкурси тебе не лякають, а надихають.",
    "contests_10": "Досвідчений учасник, який знає смак і перемог, і поразок.",
    "first_project": "Ти став частиною спільної справи, а не лише читачем.",
    "initiatives_10": "На тобі тримається життя спільноти.",
    "years_1": "Рік разом з Escapism.",
    "years_3": "Три роки: ти памʼятаєш, як усе тут починалося.",
    "years_5": "Пʼять років вірності слову та спільноті.",
    "legacy": "Великий доробок і за кількістю творів, і за обсягом.",
    "duel_first_win": "Читачі обрали твій текст у двобої на спільну тему.",
    "duel_wins_10": "Десять виграних дуелей: перевершити тебе на чужій темі непросто.",
}

# code, title, description, meaning, category, icon, rarity, position, conditions
ADDED = [
    ("awards_5", "Колекція відзнак", "Здобудь 5 нагород.",
     "Твої тексти помічають не раз і не два.",
     "journey", "star", "rare", 200, {"awards": 5}),
    ("two_elements", "Дві стихії", "50 віршів і 10 прозових творів.",
     "Тобі підкорилися і вірш, і проза: рідкісна для автора свобода.",
     "creativity", "crown", "epic", 210, {"poems": 50, "prose": 10}),
    ("unfading_pen", "Невгасиме перо", "Пиши 30 днів поспіль і маєш 100 творчих днів.",
     "Місяць без жодної пропущеної днини: дисципліна, яка стає легендою.",
     "regularity", "flame", "epic", 220, {"streak": 30, "active_days": 100}),
    ("arena_champion", "Володар арени", "3 перемоги в конкурсах і 3 у дуелях.",
     "Ти перемагаєш і в довгому змаганні, і віч-на-віч.",
     "community", "trophy", "epic", 230, {"wins": 3, "duel_wins": 3}),
    ("heart_of_community", "Серце спільноти", "25 ініціатив і 5 конкурсів.",
     "Людина, довкола якої збираються інші автори.",
     "community", "users", "epic", 240, {"initiatives": 25, "contests": 5}),
    ("master_of_word", "Владика слова", "100 000 слів і 15 нагород.",
     "Великий обсяг, визнаний знову і знову.",
     "words", "crown", "epic", 250, {"words": 100_000, "awards": 15}),
    ("immortal_name", "Безсмертне імʼя", "200 творів, 10 перемог і 5 років на платформі.",
     "Найвища відзнака Escapism: імʼя, яке лишиться в його памʼяті.",
     "journey", "crown", "legendary", 260, {"works": 200, "wins": 10, "years": 5}),
]  # fmt: skip


def _rarities(rule: str) -> None:
    op.drop_constraint(op.f("ck_achievements_rarity"), "achievements", schema=S)
    op.create_check_constraint(op.f("ck_achievements_rarity"), "achievements", rule, schema=S)


def upgrade() -> None:
    op.add_column(
        "achievements",
        sa.Column("meaning", sa.String(600), server_default="", nullable=False),
        schema=S,
    )
    _rarities(NEW)
    bind = op.get_bind()
    for code, meaning in MEANINGS.items():
        bind.execute(
            sa.text("update app.achievements set meaning = :meaning where code = :code"),
            {"code": code, "meaning": meaning},
        )
    for code, title, description, meaning, category, icon, rarity, position, conditions in ADDED:
        bind.execute(
            sa.text(
                "insert into app.achievements "
                "(id, code, title, description, meaning, category, icon, rarity, position, conditions) "
                "values (:id, :code, :title, :description, :meaning, :category, :icon, :rarity, "
                ":position, cast(:conditions as jsonb)) on conflict (code) do nothing"
            ),
            {
                "id": uuid.uuid4(),
                "code": code,
                "title": title,
                "description": description,
                "meaning": meaning,
                "category": category,
                "icon": icon,
                "rarity": rarity,
                "position": position,
                "conditions": json.dumps([{"metric": m, "threshold": t} for m, t in conditions.items()]),
            },
        )


def downgrade() -> None:
    codes = sa.bindparam("codes", [row[0] for row in ADDED], expanding=True)
    op.execute(
        sa.text(
            "delete from app.user_achievements where achievement_id in "
            "(select id from app.achievements where code in :codes)"
        ).bindparams(codes)
    )
    op.execute(sa.text("delete from app.achievements where code in :codes").bindparams(codes))
    op.execute("update app.achievements set rarity = 'rare' where rarity = 'epic'")
    _rarities(OLD)
    op.drop_column("achievements", "meaning", schema=S)
