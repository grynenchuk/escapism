"""Every badge of the old site, back in the shop at its old price. Migration 0063 brought only those
somebody owned. The six unique ones were prizes there and are not sold here either.

Revision ID: 0066
Revises: 0065
"""

import uuid
from typing import Any

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0066"
down_revision = "0065"
branch_labels = None
depends_on = None

S = "app"
FIRST_POSITION = 1000

# Number on the old site, name there, icon, shape, colours.
BADGES = [
    (0, "Книга", "book", "squircle", "efe3cf 8a6a45"),
    (4, "Серце", "heart", "heart", "f7d9de a83e55"),
    (6, "Сонце", "sun", "seal", "f8ebc4 b8892f"),
    (8, "Зошит", "notebook", "squircle", "e3eadf 66805a"),
    (9, "Олівець", "feather", "circle", "f4e4c3 a87a2c"),
    (10, "Чашка", "coffee", "circle", "f0ddcb 96623e"),
    (11, "Метелик", "butterfly", "circle", "e6e0f4 7562a3"),
    (15, "Комета", "sparkle", "circle", "dfe6f4 5a6fa0"),
    (16, "Планета", "planet", "circle", "e9e0f0 7d6496"),
    (17, "Хмаринка", "cloud", "circle", "e2ebf3 5f7f9c"),
    (18, "Дощ", "cloud", "circle", "dbe7f0 4c7393"),
    (19, "Листок", "leaf", "circle", "e2edd6 5f8340"),
    (24, "Око читача", "eye", "circle", "dfe9ea 4d7a80"),
    (27, "Вініл", "music", "circle", "e4e2e8 5e586c"),
    (29, "Маяк", "house", "shield", "dde8ee 4b7590"),
    (30, "Гори", "mountain", "shield", "e2e8e6 5b7771"),
    (32, "Рука", "heart", "circle", "f4dfd0 a5694a"),
    (33, "Розмова", "mail", "squircle", "dfe8e4 4f7d6d"),
    (101, "Поет", "feather", "circle", "c07a58 5a2a22"),
    (102, "Робот-читач", "bot", "squircle", "c3c8d2 5a6172"),
    (106, "Панк", "zap", "shield", "ff5aa0 5a1238"),
    (108, "Бібліотекарка", "library", "shield", "d08a5a 6b2f1c"),
    (109, "Котик", "cat", "circle", "d3a8f0 6b3d94"),
    (115, "Мрійник", "ghost", "circle", "b07ad8 4d1f5e"),
    (116, "Сонце", "sun", "seal", "ffc84a b8650f"),
    (117, "Ніч", "moon", "circle", "5f74d8 1c2560"),
    (118, "Блазень", "drama", "shield", "e0525a 5a2a8a"),
    (119, "Науковець", "notebook", "hexagon", "a8d86a 3f6a2c"),
    (120, "Лісова фея", "flower", "circle", "8fd07a 2f6a34"),
    (123, "Художниця", "palette", "circle", "f0955a 6b3a94"),
    (124, "Українець", "flag", "shield", "5aa0f0 1f4f9f"),
    (200, "TOP", "trophy", "shield", "b8435f 6b1f33"),
    (202, "Золото", "trophy", "circle", "ffd95e b07a10"),
    (203, "Срібло", "trophy", "circle", "e6ebf2 7b8698"),
    (204, "Бронза", "trophy", "circle", "e8a873 8a4a22"),
    (205, "Зірка", "star", "circle", "ffdc6a c07c10"),
    (207, "Книжка", "book", "circle", "6ac7a0 1c6a4c"),
    (208, "Сузір'я", "sparkles", "circle", "b3a2f0 5a45a8"),
    (209, "Комета", "sparkle", "circle", "8fc4f5 2a5c9a"),
    (210, "Перо", "feather", "circle", "9ee8c8 0f6b4c"),
    (211, "Чорнило", "feather", "circle", "8a97d8 343d73"),
    (212, "Місяць", "moon", "circle", "c9c2ff 4d41ad"),
    (214, "Троянда", "rose", "circle", "ff8fa0 a31739"),
    (216, "Кристал", "gem", "diamond", "9ff0ec 1f8088"),
    (217, "Портал", "orbit", "circle", "c79aff 5a28b0"),
    (218, "Космос", "planet", "circle", "f0b86c 8a4ab0"),
    (221, "Хвиля", "cloud", "circle", "8fdcf0 1f6f98"),
    (223, "Магічна книга", "book", "circle", "d79aff 6a2a9a"),
    (302, "Тиха комета", "sparkle", "star", "a8d0ff 5a5af0 f0a0e0"),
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
    bind = op.get_bind()
    slugs = bind.scalars(sa.text(f"select slug from {S}.shop_items where slug like 'old-badge-%'"))
    for slug in slugs.all():
        number = int(slug.removeprefix("old-badge-"))
        rarity, price, about = terms(number)
        bind.execute(
            sa.text(
                f"update {S}.shop_items set access = :access, price = :price, rarity = :rarity,"
                " description = :about, position = :position, is_active = true where slug = :slug"
            ),
            {
                "access": "paid" if price else "exclusive",
                "price": price,
                "rarity": rarity,
                "about": about,
                "position": FIRST_POSITION + number,
                "slug": slug,
            },
        )


def downgrade() -> None:
    bind = op.get_bind()
    rows = catalogue()
    ids, slugs = {"ids": [row["id"] for row in rows]}, {"slugs": [row["slug"] for row in rows]}
    bind.execute(sa.text(f"delete from {S}.inventory_items where item_id = any(:ids)"), ids)
    bind.execute(sa.text(f"delete from {S}.shop_items where id = any(:ids)"), ids)
    worn = "appearance ->> 'badge' = any(:slugs)"
    bind.execute(sa.text(f"update {S}.profiles set appearance = appearance - 'badge' where {worn}"), slugs)
    bind.execute(
        sa.text(
            f"update {S}.shop_items set access = 'exclusive', price = 0, is_active = false"
            " where slug like 'old-badge-%'"
        )
    )


def terms(number: int) -> tuple[str, int, str]:
    """The rarity, the price on the old site and what is said of it."""
    if number < 100:
        return "common", 300, "Простий значок із першого Escapism."
    if number < 200:
        return "rare", 500, "Кольоровий значок із першого Escapism."
    if number < 300:
        return "epic", 1000, "Яскравий значок із першого Escapism."
    return "mythic", 0, "Унікальний значок із рулетки першого Escapism. Не продається."


def catalogue() -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for number, name, icon, shape, colours in BADGES:
        rarity, price, about = terms(number)
        slug = f"old-badge-{number}"
        rows.append(
            {
                "id": uuid.uuid5(uuid.NAMESPACE_URL, f"escapism:shop:{slug}"),
                "slug": slug,
                "category": "badge",
                "name": name,
                "description": about,
                "access": "paid" if price else "exclusive",
                "price": price,
                "rarity": rarity,
                "value": {
                    "icon": icon,
                    "shape": shape,
                    "colours": [f"#{colour}" for colour in colours.split()],
                    "shine": number >= 200,
                    "finish": "flat",
                },
                "position": FIRST_POSITION + number,
                "is_active": True,
            }
        )
    return rows
