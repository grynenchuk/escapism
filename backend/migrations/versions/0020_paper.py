"""Paper for writing: a new category of the shop, with its first sheets."""

import uuid

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None

S = "app"
OLD = "'theme', 'accent', 'font', 'background', 'badge', 'frame', 'icon', 'cover', 'effect'"
FIRST_POSITION = 200

# slug, name, description, price, rarity, paper, ink, line, texture, edge
SHEETS = (
    (
        "sheet",
        "Аркуш паперу",
        "Чистий теплий аркуш.",
        0,
        "common",
        "fbf8f0",
        "262019",
        "d8cfbd",
        "plain",
        "straight",
    ),
    (
        "ruled",
        "Зошит у лінійку",
        "Шкільні лінійки, щоб рядки не тікали.",
        80,
        "common",
        "fdfcf7",
        "1d2433",
        "b9cbe4",
        "ruled",
        "straight",
    ),
    (
        "squared",
        "Зошит у клітинку",
        "Для планів, схем і віршів драбинкою.",
        80,
        "common",
        "fcfdfb",
        "1c2620",
        "c3d9cb",
        "grid",
        "straight",
    ),
    (
        "notebook",
        "Записник",
        "Кремовий папір у крапку з рваним краєм.",
        120,
        "common",
        "f7f0e1",
        "2b2318",
        "b5a583",
        "dots",
        "torn",
    ),
    (
        "kraft",
        "Крафтовий папір",
        "Шорсткий коричневий аркуш.",
        150,
        "rare",
        "d9bd93",
        "22170b",
        "a8865a",
        "grain",
        "deckle",
    ),
    (
        "night",
        "Нічний записник",
        "Темний папір і світле чорнило.",
        200,
        "rare",
        "1d2130",
        "eceaf4",
        "3a4157",
        "ruled",
        "straight",
    ),
    (
        "parchment",
        "Старий пергамент",
        "Пожовклий аркуш із нерівним краєм.",
        200,
        "rare",
        "ead9ae",
        "33230d",
        "b99a5b",
        "grain",
        "deckle",
    ),
    (
        "burnt",
        "Обпалений аркуш",
        "Ніби щойно врятований із каміна.",
        300,
        "epic",
        "efdcb2",
        "2a1606",
        "b98d4f",
        "grain",
        "burnt",
    ),
)


def _category(values: str) -> None:
    op.drop_constraint(op.f("ck_shop_items_category"), "shop_items", schema=S)
    op.create_check_constraint(
        op.f("ck_shop_items_category"), "shop_items", f"category in ({values})", schema=S
    )


def upgrade() -> None:
    _category(f"{OLD}, 'paper'")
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
        schema=S,
    )
    op.bulk_insert(
        items,
        [
            {
                "id": uuid.uuid5(uuid.NAMESPACE_URL, f"escapism:shop:paper-{slug}"),
                "slug": f"paper-{slug}",
                "category": "paper",
                "name": name,
                "description": description,
                "access": "paid" if price else "free",
                "price": price,
                "rarity": rarity,
                "value": {
                    "paper": f"#{paper}",
                    "ink": f"#{ink}",
                    "line": f"#{line}",
                    "texture": texture,
                    "edge": edge,
                },
                "position": FIRST_POSITION + at,
            }
            for at, (slug, name, description, price, rarity, paper, ink, line, texture, edge) in enumerate(
                SHEETS
            )
        ],
    )


def downgrade() -> None:
    op.execute(
        f"delete from {S}.inventory_items where item_id in "
        f"(select id from {S}.shop_items where category = 'paper')"
    )
    op.execute(f"delete from {S}.shop_items where category = 'paper'")
    _category(OLD)
