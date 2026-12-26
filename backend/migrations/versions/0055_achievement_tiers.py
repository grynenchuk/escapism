"""First steps and higher tiers for reading, responding, duels and events; readers' response to an author.

Revision ID: 0055
Revises: 0054
"""

import json
import uuid

import sqlalchemy as sa
from alembic import op

revision = "0055"
down_revision = "0054"
branch_labels = None
depends_on = None

# code, title, description, meaning, category, icon, rarity, position, conditions
ADDED = [
    ("finished_1", "До останньої крапки", "Дочитай до кінця твір іншого автора.",
     "Ти подарував комусь найцінніше: уважного читача.",
     "reading", "book", "common", 400, {"finished_works": 1}),
    ("finished_10", "Читацький вечір", "Дочитай до кінця 10 творів інших авторів.",
     "Чужі історії вже стали частиною твоїх вечорів.",
     "reading", "book", "uncommon", 401, {"finished_works": 10}),
    ("finished_200", "Той, хто читає все", "Дочитай до кінця 200 творів інших авторів.",
     "Двісті разів ти дійшов з автором до фіналу.",
     "reading", "library", "epic", 402, {"finished_works": 200}),
    ("reviewed_1", "Перше слово автору", "Залиш змістовний відгук до твору іншого автора.",
     "Для того, хто пише, один щирий відгук важить багато.",
     "reading", "feather", "common", 410, {"reviewed_works": 1}),
    ("reviewed_10", "Уважний співрозмовник", "Залиш змістовні відгуки до 10 творів інших авторів.",
     "Автори вже знають: ти справді читаєш.",
     "reading", "feather", "uncommon", 411, {"reviewed_works": 10}),
    ("reviewed_100", "Критик із серцем", "Залиш змістовні відгуки до 100 творів інших авторів.",
     "Сто авторів почули від тебе не «гарно», а чому.",
     "reading", "star", "epic", 412, {"reviewed_works": 100}),
    ("reposts_1", "Передай далі", "Пошир на своїй сторінці твір іншого автора.",
     "Гарний текст хочеться показати друзям.",
     "reading", "star", "common", 420, {"reposts": 1}),
    ("votes_1", "Мій голос", "Проголосуй у конкурсі чи дуелі.",
     "Переможця обрано й твоїм голосом.",
     "judging", "users", "common", 430, {"votes": 1}),
    ("votes_50", "Голос читацької ради", "Проголосуй у 50 конкурсах чи дуелях.",
     "Пʼятдесят разів ти читав уважно, щоб обрати чесно.",
     "judging", "users", "rare", 431, {"votes": 50}),
    ("likes_10", "Відгукнулося", "Збери 10 вподобань на своїх творах.",
     "Хтось упізнав у твоїх рядках себе.",
     "recognition", "star", "common", 440, {"likes_received": 10}),
    ("likes_100", "Сто сердець", "Збери 100 вподобань на своїх творах.",
     "Твої тексти зачіпають, і це видно.",
     "recognition", "star", "uncommon", 441, {"likes_received": 100}),
    ("likes_500", "Улюблений голос", "Збери 500 вподобань на своїх творах.",
     "Читачі чекають саме на твої рядки.",
     "recognition", "star", "rare", 442, {"likes_received": 500}),
    ("likes_2000", "Народна любов", "Збери 2 000 вподобань на своїх творах.",
     "Дві тисячі разів хтось не зміг пройти повз.",
     "recognition", "crown", "epic", 443, {"likes_received": 2_000}),
    ("followers_5", "Перші вірні", "Збери 5 підписників.",
     "Є люди, які хочуть прочитати й наступний твір.",
     "recognition", "users", "common", 450, {"followers": 5}),
    ("followers_50", "Літературний салон", "Збери 50 підписників.",
     "Довкола твого слова склалося власне коло.",
     "recognition", "users", "uncommon", 451, {"followers": 50}),
    ("followers_200", "Повна зала", "Збери 200 підписників.",
     "Стільки людей зібралося б на твій вечір.",
     "recognition", "users", "rare", 452, {"followers": 200}),
    ("followers_1000", "Голос покоління", "Збери 1 000 підписників.",
     "Тисяча людей чекає, що ти скажеш далі.",
     "recognition", "crown", "legendary", 453, {"followers": 1_000}),
    ("streak_3", "Три дні натхнення", "Публікуй твори 3 дні поспіль.",
     "Три дні поспіль — і звичка вже зароджується.",
     "regularity", "flame", "common", 460, {"streak": 3}),
    ("streak_30", "Місяць без пауз", "Публікуй твори 30 днів поспіль.",
     "Місяць, у якому не було дня без рядка.",
     "regularity", "flame", "rare", 461, {"streak": 30}),
    ("duels_10", "Досвідчений дуелянт", "Проведи 10 дуелей.",
     "Ти знаєш, як писати, коли поруч пише суперник.",
     "community", "flame", "uncommon", 470, {"duels": 10}),
    ("events_25", "Душа зустрічей", "Візьми участь у 25 подіях.",
     "Без тебе літературний вечір уже не той.",
     "community", "calendar", "rare", 471, {"events_joined": 25}),
    ("contests_25", "Людина-турнір", "Візьми участь у 25 конкурсах.",
     "Двадцять пʼять разів ти сказав собі: спробую.",
     "community", "trophy", "epic", 472, {"contests": 25}),
    ("give_and_take", "Слово за слово", "10 власних творів і 10 змістовних відгуків іншим.",
     "Ти не лише пишеш, а й слухаєш: саме так живе література.",
     "journey", "users", "rare", 480, {"works": 10, "reviewed_works": 10}),
    ("reader_soul", "Душа читача", "Дочитай 100 творів, дай 50 відгуків і проголосуй 20 разів.",
     "Кожен автор мріє про такого читача, як ти.",
     "reading", "crown", "epic", 481, {"finished_works": 100, "reviewed_works": 50, "votes": 20}),
    ("keeper_of_shelves", "Хранитель полиць", "Дочитай 500 творів і дай 200 змістовних відгуків.",
     "Памʼять цієї бібліотеки тримається на таких читачах.",
     "reading", "library", "legendary", 482, {"finished_works": 500, "reviewed_works": 200}),
]  # fmt: skip


def upgrade() -> None:
    bind = op.get_bind()
    for code, title, description, meaning, category, icon, rarity, position, conditions in ADDED:
        # As in 0053: where a rule already rewards the same thing, one is enough.
        bind.execute(
            sa.text(
                "insert into app.achievements "
                "(id, code, title, description, meaning, category, icon, rarity, position, conditions) "
                "select :id, :code, :title, :description, :meaning, :category, :icon, :rarity, "
                ":position, cast(:conditions as jsonb) where not exists ("
                "select 1 from app.achievements where conditions = cast(:conditions as jsonb) "
                "and is_active and archived_at is null) on conflict (code) do nothing"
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
