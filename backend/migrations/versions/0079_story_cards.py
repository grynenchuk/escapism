"""Stories show a post or a comment as a card, a card stands where its author put it, and the shop sells
special faces, backgrounds and frames for stories. Nothing already owned, worn or published changes."""

import uuid
from typing import Any

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0079"
down_revision = "0078"
branch_labels = None
depends_on = None

S = "app"
OLD = (
    "'theme', 'accent', 'font', 'style', 'background', 'badge', 'frame', 'icon', 'cover', 'effect', "
    "'paper', 'avatar', 'bookplate'"
)
CONTENT = "work_id is not null or media_id is not null or jsonb_array_length(texts) > 0"
FIRST_POSITION = 700


def _category(values: str) -> None:
    op.drop_constraint(op.f("ck_shop_items_category"), "shop_items", schema=S, type_="check")
    op.create_check_constraint(
        op.f("ck_shop_items_category"), "shop_items", f"category in ({values})", schema=S
    )


def _content(rule: str) -> None:
    op.drop_constraint(op.f("ck_stories_content"), "stories", schema=S, type_="check")
    op.create_check_constraint(op.f("ck_stories_content"), "stories", rule, schema=S)


def upgrade() -> None:
    op.add_column("stories", sa.Column("post_id", sa.Uuid(), nullable=True), schema=S)
    op.add_column("stories", sa.Column("card", JSONB(), nullable=True), schema=S)
    op.add_column("stories", sa.Column("frame", sa.String(10), server_default="", nullable=False), schema=S)
    op.create_foreign_key(
        op.f("fk_stories_post_id_posts"),
        "stories",
        "posts",
        ["post_id"],
        ["id"],
        source_schema=S,
        referent_schema=S,
        ondelete="CASCADE",
    )
    op.create_index("ix_stories_post_id", "stories", ["post_id"], schema=S)
    _content(f"{CONTENT} or post_id is not null")

    _category(f"{OLD}, 'story'")
    items = sa.table(
        "shop_items",
        *(
            sa.column(name, kind)
            for name, kind in (
                ("id", sa.Uuid()),
                ("slug", sa.String()),
                ("category", sa.String()),
                ("name", sa.String()),
                ("description", sa.String()),
                ("access", sa.String()),
                ("price", sa.Integer()),
                ("rarity", sa.String()),
                ("value", JSONB()),
                ("position", sa.Integer()),
            )
        ),
        schema=S,
    )
    op.bulk_insert(items, catalogue())


def downgrade() -> None:
    bind = op.get_bind()
    gone = f"select id from {S}.shop_items where category = 'story'"
    bind.execute(sa.text(f"delete from {S}.inventory_items where item_id in ({gone})"))
    bind.execute(sa.text(f"delete from {S}.shop_items where category = 'story'"))
    _category(OLD)
    # A story that shows nothing but a post has nothing left to show.
    bind.execute(sa.text(f"delete from {S}.stories where not ({CONTENT})"))
    _content(CONTENT)
    op.drop_index("ix_stories_post_id", "stories", schema=S)
    op.drop_constraint(op.f("fk_stories_post_id_posts"), "stories", schema=S, type_="foreignkey")
    for column in ("frame", "card", "post_id"):
        op.drop_column("stories", column, schema=S)


def catalogue() -> list[dict[str, Any]]:
    things = [
        ("font", "letter", "Шрифт «Лист»", "Живий почерк, ніби з конверта.", 120, "common"),
        ("font", "poster", "Шрифт «Афіша кав’ярні»", "Тонкі високі літери від руки.", 120, "common"),
        ("font", "tale", "Шрифт «Казка»", "Літери зі старої дитячої книжки.", 150, "rare"),
        ("background", "manuscript", "Тло «Рукопис»", "Теплий папір, що пам’ятає перо.", 150, "common"),
        ("background", "starry", "Тло «Зоряна ніч»", "Небо, повне дрібних зірок.", 200, "rare"),
        ("background", "aurora", "Тло «Сяйво»", "Північне світло над темрявою.", 250, "rare"),
        ("background", "velvet", "Тло «Оксамит»", "Вишнева завіса із золотим світлом.", 300, "epic"),
        ("frame", "gold", "Рамка «Золото»", "Дві тонкі золоті лінії з ромбами в кутах.", 200, "rare"),
        ("frame", "laurel", "Рамка «Лаври»", "Золоті гілочки в кутах історії.", 200, "rare"),
        ("frame", "stamp", "Рамка «Марка»", "Тонкий зубчастий край старої марки.", 150, "common"),
        ("frame", "corners", "Рамка «Альбом»", "Куточки, якими тримали світлини в альбомі.", 150, "common"),
        ("frame", "pearls", "Рамка «Перлини»", "Нитка дрібних перлин довкола історії.", 200, "rare"),
        ("frame", "lace", "Рамка «Мереживо»", "Плетений край, легкий, мов подих.", 250, "rare"),
        ("frame", "arch", "Рамка «Вікно»", "Високе вікно, за яким твоя історія.", 250, "rare"),
        ("frame", "deco", "Рамка «Ар-деко»", "Строгі лінії з афіш двадцятих років.", 250, "rare"),
        ("frame", "vine", "Рамка «Лоза»", "Тонкі пагони з листям і цвітом.", 300, "epic"),
        ("frame", "moon", "Рамка «Місяць»", "Серп і дві зорі над рядками.", 300, "epic"),
        ("frame", "frost", "Рамка «Іній»", "Морозні візерунки на шибці.", 300, "epic"),
        ("frame", "silk", "Рамка «Шовк»", "Стрічка, що переливається рожевим і золотим.", 350, "epic"),
    ]
    return [
        {
            "id": uuid.uuid5(uuid.NAMESPACE_URL, f"escapism:shop:story-{part}-{look}"),
            "slug": f"story-{part}-{look}",
            "category": "story",
            "name": name,
            "description": description,
            "access": "paid",
            "price": price,
            "rarity": rarity,
            "value": {"part": part, "look": look},
            "position": FIRST_POSITION + at,
        }
        for at, (part, look, name, description, price, rarity) in enumerate(things)
    ]
