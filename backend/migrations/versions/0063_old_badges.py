"""The badges people bought or won on the old site, redrawn as metal and enamel. They are not for sale:
`python -m app.legacy_import <dump> --only-purchases` gives them back to their owners.

Revision ID: 0063
Revises: 0062
"""

import uuid
from typing import Any

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0063"
down_revision = "0062"
branch_labels = None
depends_on = None

S = "app"
FIRST_POSITION = 900

# Number on the old site, name there, icon, shape, colours.
BADGES = [
    (1, "Перо", "feather", "circle", "f3f5fa 8a94a8"),
    (2, "Прапор України", "flag", "shield", "ffd84a 1f5fbf"),
    (3, "Іскра", "sparkle", "diamond", "f7f0dc a8935f"),
    (5, "Місяць", "moon", "circle", "e8ecf7 6f7ba0"),
    (7, "Зірка", "star", "seal", "f7efd8 b0955a"),
    (12, "Свічка", "flame", "circle", "f6dfc4 a86f3c"),
    (13, "Ключ", "key", "shield", "f0e3c6 96793f"),
    (14, "Друкарська машинка", "keyboard", "squircle", "e4e7ee 6d7689"),
    (20, "Квітка", "flower", "circle", "f6e3ea a8718a"),
    (21, "Троянда", "rose", "circle", "f7d9dc a34a58"),
    (22, "Скрипковий ключ", "clef", "squircle", "efe7d6 8f7a52"),
    (23, "Нота", "note", "circle", "e2eaf2 647a94"),
    (25, "Маски", "drama", "shield", "efe2f2 806596"),
    (26, "Рамка історії", "frame", "squircle", "f1e6cf 98783c"),
    (28, "Дім", "house", "shield", "f0ddcb 98694a"),
    (31, "Кит", "whale", "circle", "dcebf5 4f7c9e"),
    (34, "Лист", "mail", "squircle", "f3ead9 9a7f55"),
    (35, "Нескінченність", "infinity", "hexagon", "e6e9f2 6c7696"),
    (36, "Кролик", "rabbit", "circle", "f2ece8 94807a"),
    (100, "Українка", "flower", "seal", "f2b632 b3122b"),
    (103, "Космічний робот", "bot", "squircle", "5fb7e8 1c3f7a"),
    (104, "Космонавтка", "rocket", "hexagon", "8a7cf0 27206b"),
    (105, "Дух лісу", "ghost", "circle", "6fcf97 14532d"),
    (107, "Чарівниця", "wand", "hexagon", "b57bee 4a1a78"),
    (110, "Інопланетянин", "satellite", "squircle", "7be0a3 12594a"),
    (111, "Хмаринка", "cloud", "circle", "8fc7f2 2c5b96"),
    (112, "Грибочок", "mushroom", "circle", "f0785a 7a1c1c"),
    (113, "Дракон", "dragon", "shield", "38b58f 0d4037"),
    (114, "Янгол", "swan", "circle", "f0cf86 8a5f1c"),
    (121, "Космос", "orbit", "hexagon", "7a6ff0 1b1450"),
    (122, "Телевізор", "tv", "squircle", "f0955a 7a3412"),
    (125, "Природописець", "notebook", "squircle", "a8c46a 3f5a1c"),
    (126, "Лісничка", "trees", "shield", "5fae6e 1c4a2a"),
    (127, "Ботанік", "leaf", "circle", "8fcf6a 2c5e1c"),
    (128, "Мандрівник", "compass", "seal", "e0a85a 6b3f12"),
    (129, "Дерево", "tree", "circle", "7ab86a 31501c"),
    (130, "Птахи", "bird", "circle", "6ab8d8 1c4a6b"),
    (131, "Садівниця", "sprout", "shield", "a6d86a 38661c"),
    (201, "VIP", "crown", "shield", "ffd76a a8690f"),
    (206, "Іскра", "sparkles", "star", "ffcf5a b3560f"),
    (213, "Сонце", "sun", "seal", "ffdb6a c2700f"),
    (215, "Лотос", "flower", "circle", "ffc2d4 a83a6b"),
    (219, "Полум'я", "flame", "shield", "ffb04a a8280f"),
    (220, "Метелик", "butterfly", "circle", "9ad8ff 2a56b0"),
    (222, "Кіт-читач", "cat", "squircle", "ffd08a 94551c"),
    (300, "Вічне сузір'я", "sparkles", "star", "ffe08a 8a6cf0 3ad0e0"),
    (301, "Портал між сторінками", "orbit", "circle", "b06cf0 3a6cf0 f06cc0"),
    (303, "Сатурновий архів", "planet", "hexagon", "f0b86c b04ad0 5a5af0"),
    (304, "Літературне затемнення", "eclipse", "circle", "f0a03a 3a2a7a c03a6a"),
    (305, "Бібліотека вночі", "library", "shield", "5a7af0 2a1c6a c09af0"),
]


def upgrade() -> None:
    items = sa.table(
        "shop_items",
        sa.column("id", sa.Uuid()),
        sa.column("slug", sa.String()),
        sa.column("category", sa.String()),
        sa.column("name", sa.String()),
        sa.column("description", sa.String()),
        sa.column("access", sa.String()),
        sa.column("price", sa.Integer()),
        sa.column("rarity", sa.String()),
        sa.column("value", JSONB()),
        sa.column("position", sa.Integer()),
        sa.column("is_active", sa.Boolean()),
        schema=S,
    )
    op.bulk_insert(items, catalogue())


def downgrade() -> None:
    bind = op.get_bind()
    rows = catalogue()
    ids, slugs = {"ids": [row["id"] for row in rows]}, {"slugs": [row["slug"] for row in rows]}
    bind.execute(sa.text(f"delete from {S}.inventory_items where item_id = any(:ids)"), ids)
    bind.execute(sa.text(f"delete from {S}.shop_items where id = any(:ids)"), ids)
    worn = "appearance ->> 'badge' = any(:slugs)"
    bind.execute(sa.text(f"update {S}.profiles set appearance = appearance - 'badge' where {worn}"), slugs)


def catalogue() -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for number, name, icon, shape, colours in BADGES:
        # What it cost there decides how it is made: plain ones are cast, animated ones shine.
        if number < 100:
            rarity, finish, shine, origin = "rare", "metal", False, "Литий значок"
        elif number < 200:
            rarity, finish, shine, origin = "epic", "glass", True, "Емалевий значок"
        elif number < 300:
            rarity, finish, shine, origin = "legendary", "metal", True, "Коштовний значок"
        else:
            rarity, finish, shine, origin = "mythic", "holo", True, "Єдиний у своєму роді значок"
        slug = f"old-badge-{number}"
        rows.append(
            {
                "id": uuid.uuid5(uuid.NAMESPACE_URL, f"escapism:shop:{slug}"),
                "slug": slug,
                "category": "badge",
                "name": name,
                "description": f"{origin} з першої крамниці Escapism. Більше не продається.",
                "access": "exclusive",
                "price": 0,
                "rarity": rarity,
                "value": {
                    "icon": icon,
                    "shape": shape,
                    "colours": [f"#{colour}" for colour in colours.split()],
                    "shine": shine,
                    "finish": finish,
                },
                "position": FIRST_POSITION + len(rows),
                # Seen only by those who have it.
                "is_active": False,
            }
        )
    return rows
