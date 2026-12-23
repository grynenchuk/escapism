"""Achievements for more than volume: rhythm, reading, responding to others and judging.

Revision ID: 0053
Revises: 0052
"""

import json
import uuid

import sqlalchemy as sa
from alembic import op

revision = "0053"
down_revision = "0052"
branch_labels = None
depends_on = None

# code, title, description, meaning, category, icon, rarity, position, conditions
ADDED = [
    ("duels_1", "Рукавичку кинуто", "Проведи першу дуель.",
     "Ти вийшов зі своїм текстом віч-на-віч проти іншого.",
     "community", "flame", "common", 300, {"duels": 1}),
    ("duels_25", "Невтомний дуелянт", "Проведи 25 дуелей.",
     "Чужа тема й короткий строк тебе давно не лякають.",
     "community", "flame", "rare", 301, {"duels": 25}),
    ("wins_1", "Перший тріумф", "Переможи в конкурсі.",
     "Серед багатьох текстів обрали саме твій.",
     "community", "trophy", "uncommon", 302, {"wins": 1}),
    ("wins_5", "Улюбленець журі й читачів", "Здобудь 5 перемог у конкурсах.",
     "Пʼять перемог не бувають випадковими.",
     "community", "trophy", "epic", 303, {"wins": 5}),
    ("streak_7", "Тиждень без пауз", "Публікуй твори 7 днів поспіль.",
     "Сім днів поспіль письмо було важливішим за втому.",
     "regularity", "flame", "uncommon", 310, {"streak": 7}),
    ("streak_100", "Сто днів поспіль", "Публікуй твори 100 днів поспіль.",
     "Сто днів без жодної перерви: так пишуть одиниці.",
     "regularity", "crown", "legendary", 311, {"streak": 100}),
    ("events_1", "Перша зустріч", "Візьми участь у події.",
     "Література для тебе — це ще й люди поруч.",
     "community", "calendar", "common", 320, {"events_joined": 1}),
    ("events_10", "Свій у залі", "Візьми участь у 10 подіях.",
     "Тебе вже впізнають на літературних зустрічах.",
     "community", "calendar", "uncommon", 321, {"events_joined": 10}),
    ("project_posts_50", "Душа розмови", "Опублікуй 50 дописів у спільнотах і подіях.",
     "Там, де ти пишеш, розмова не згасає.",
     "community", "users", "rare", 322, {"project_posts": 50}),
    ("all_rounder", "Майстер на всі руки", "10 віршів, 10 прозових творів, конкурс і дуель.",
     "Вірш, проза, змагання й двобій: ти спробував усе.",
     "creativity", "star", "rare", 330, {"poems": 10, "prose": 10, "contests": 1, "duels": 1}),
    ("night_10", "Нічна зміна", "Опублікуй 10 творів між північчю та пʼятою ранку.",
     "Коли місто спить, твої рядки щойно прокидаються.",
     "regularity", "star", "uncommon", 340, {"night_works": 10}),
    ("four_seasons", "Чотири пори року", "Публікуй твори взимку, навесні, влітку й восени.",
     "Твоє письмо має всі барви року.",
     "regularity", "calendar", "uncommon", 341, {"seasons": 4}),
    ("comeback", "Повернення", "Опублікуй новий твір після 90 днів тиші.",
     "Пауза — теж частина шляху. Головне, що ти повернувся.",
     "journey", "feather", "uncommon", 342, {"comeback": 90}),
    ("long_work", "Велика форма", "Опублікуй один твір на 20 000 слів.",
     "Ти довів до читача великий текст, а не лише задум.",
     "prose", "library", "rare", 343, {"longest_work": 20_000}),
    ("fruitful_day", "Плідний день", "Опублікуй 3 твори за один день.",
     "Бувають дні, коли слова приходять самі.",
     "creativity", "scroll", "common", 344, {"best_day": 3}),
    ("finished_50", "Книголюб", "Дочитай до кінця 50 творів інших авторів.",
     "Кожному автору потрібен той, хто дочитає до крапки.",
     "reading", "book", "rare", 350, {"finished_works": 50}),
    ("reposts_20", "Першовідкривач", "Пошир на своїй сторінці 20 творів інших авторів.",
     "Завдяки тобі чужі рядки знаходять нових читачів.",
     "reading", "star", "uncommon", 351, {"reposts": 20}),
    ("reviewed_25", "Чуйний читач", "Залиш змістовні відгуки до 25 творів інших авторів.",
     "Ти не просто читаєш, а відповідаєш автору.",
     "reading", "feather", "rare", 352, {"reviewed_works": 25}),
    ("quoted_10", "Олівець на берегах", "Відгукнися на цитату в 10 творах інших авторів.",
     "Ти помічаєш рядок, повз який інші пройшли б.",
     "reading", "scroll", "uncommon", 353, {"quoted_works": 10}),
    ("votes_10", "Чесний голос", "Проголосуй у 10 конкурсах чи дуелях.",
     "Без уважних голосів не було б справедливих перемог.",
     "judging", "users", "uncommon", 360, {"votes": 10}),
    ("judged_20", "Суддівська мантія", "Оціни в журі 20 конкурсних робіт.",
     "Тобі довіряють чужі тексти й чужі надії.",
     "judging", "crown", "epic", 361, {"judged": 20}),
]  # fmt: skip


def upgrade() -> None:
    bind = op.get_bind()
    for code, title, description, meaning, category, icon, rarity, position, conditions in ADDED:
        # The old site brought rules of its own: one that already rewards the same thing is enough.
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
