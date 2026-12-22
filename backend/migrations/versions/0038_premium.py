"""Premium bought with Sparks, promotion of posts and works, premium reactions, avatars and items.

The starting Premium collection is added here, like the shop's first catalogue; afterwards the
administration manages it.
"""

import uuid
from typing import Any

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0038"
down_revision = "0037"
branch_labels = None
depends_on = None

S = "app"

OLD_CATEGORIES = (
    "'theme', 'accent', 'font', 'background', 'badge', 'frame', 'icon', 'cover', 'effect', 'paper'"
)
OLD_ACCESS = "'free', 'paid', 'exclusive'"
OLD_REACTIONS = "'like', 'love', 'laugh', 'wow', 'support'"
NEW_REACTIONS = f"{OLD_REACTIONS}, 'fire', 'crown', 'sparkle', 'rofl', 'melt', 'quill'"


def _check(table: str, name: str, column: str, values: str) -> None:
    op.drop_constraint(op.f(f"ck_{table}_{name}"), table, schema=S)
    op.create_check_constraint(op.f(f"ck_{table}_{name}"), table, f"{column} in ({values})", schema=S)


# slug, category, name, description, access, price, rarity, value
def _avatar(
    slug: str, name: str, glyph: str, colours: str, price: int = 0, rarity: str = "epic"
) -> tuple[Any, ...]:
    access = "paid" if price else "premium"
    value = {"glyph": glyph, "colours": colours.split()}
    return (slug, "avatar", name, "Аватарка замість ініціалів.", access, price, rarity, value)


def _premium(slug: str, category: str, name: str, description: str, value: dict[str, Any]) -> tuple[Any, ...]:
    return (slug, category, name, description, "premium", 0, "legendary", value)


ITEMS = [
    _avatar("avatar-cat", "Кіт на підвіконні", "🐈", "#f6d365 #fda085", 150, "common"),
    _avatar("avatar-owl", "Нічна сова", "🦉", "#30415d #7a6ff0", 250, "rare"),
    _avatar("avatar-moon", "Місяць уповні", "🌙", "#141e30 #35577d", 400, "rare"),
    _avatar("premium-avatar-dragon", "Дракон рукописів", "🐉", "#0f9b8e #134e5e #f7b733"),
    _avatar("premium-avatar-fox", "Лис-оповідач", "🦊", "#ff512f #f09819"),
    _avatar("premium-avatar-unicorn", "Єдиноріг", "🦄", "#a18cd1 #fbc2eb #8fd3f4"),
    _avatar("premium-avatar-butterfly", "Метелик", "🦋", "#4facfe #00f2fe"),
    _avatar("premium-avatar-octopus", "Восьминіг із чорнилом", "🐙", "#c33764 #1d2671"),
    _avatar("premium-avatar-mage", "Чарівник слова", "🧙", "#41295a #2f0743 #f5af19"),
    _avatar("premium-avatar-crystal", "Кришталева куля", "🔮", "#614385 #516395"),
    _avatar("premium-avatar-swan", "Лебідь", "🦢", "#8e9eab #eef2f3"),
    _premium(
        "premium-frame-sovereign",
        "frame",
        "Золотий вінець",
        "Рамка для тих, хто з Преміумом.",
        {"style": "gold", "colours": ["#f7d774", "#b8860b", "#fff3b0"]},
    ),
    _premium(
        "premium-frame-prism",
        "frame",
        "Призма",
        "Голографічна рамка, що переливається.",
        {"style": "holo", "colours": ["#ff6ec4", "#7873f5", "#4ade80"]},
    ),
    _premium(
        "premium-frame-comet",
        "frame",
        "Комета",
        "Іскри, що кружляють навколо аватарки.",
        {"style": "orbit", "colours": ["#60a5fa", "#f472b6"]},
    ),
    _premium(
        "premium-effect-embers", "effect", "Жарини", "Теплий жар навколо аватарки.", {"effect": "embers"}
    ),
    _premium(
        "premium-effect-aurora", "effect", "Сяйво", "Північне сяйво навколо аватарки.", {"effect": "aurora"}
    ),
    _premium(
        "premium-cover-nightfall",
        "cover",
        "Преміальна ніч",
        "Зоряна обкладинка профілю.",
        {"pattern": "stars", "colours": ["#0b1026", "#3b1d6e", "#f7d774"]},
    ),
    _premium(
        "premium-cover-silk",
        "cover",
        "Шовк",
        "М'яка переливчаста обкладинка профілю.",
        {"pattern": "mesh", "colours": ["#ff9a9e", "#a18cd1", "#fad0c4"]},
    ),
]
FIRST_POSITION = 300


def _ids() -> list[uuid.UUID]:
    return [uuid.uuid5(uuid.NAMESPACE_URL, f"escapism:shop:{row[0]}") for row in ITEMS]


def upgrade() -> None:
    op.add_column("profiles", sa.Column("premium_until", sa.DateTime(timezone=True)), schema=S)
    _check("shop_items", "category", "category", f"{OLD_CATEGORIES}, 'avatar'")
    _check("shop_items", "access", "access", f"{OLD_ACCESS}, 'premium'")
    _check("post_likes", "kind", "kind", NEW_REACTIONS)

    op.create_table(
        "promotions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("post_id", sa.Uuid(), nullable=True),
        sa.Column("work_id", sa.Uuid(), nullable=True),
        sa.Column("hours", sa.Integer(), nullable=False),
        sa.Column("price", sa.Integer(), nullable=False),
        sa.Column("views", sa.Integer(), server_default="0", nullable=False),
        sa.Column("request_id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("num_nonnulls(post_id, work_id) = 1", name=op.f("ck_promotions_one_target")),
        sa.CheckConstraint("price >= 0", name=op.f("ck_promotions_price_not_negative")),
        sa.ForeignKeyConstraint(["user_id"], ["app.users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["post_id"], ["app.posts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["work_id"], ["app.works.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_promotions")),
        sa.UniqueConstraint("user_id", "request_id", name="uq_promotions_user_id"),
        schema=S,
    )
    op.create_index("ix_promotions_ends", "promotions", ["ends_at"], schema=S)
    op.create_index("ix_promotions_user_newest", "promotions", ["user_id", "created_at"], schema=S)
    op.create_index("ix_promotions_post_id", "promotions", ["post_id"], schema=S)
    op.create_index("ix_promotions_work_id", "promotions", ["work_id"], schema=S)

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
    names = ("slug", "category", "name", "description", "access", "price", "rarity", "value")
    op.bulk_insert(
        items,
        [
            {"id": item_id, "position": FIRST_POSITION + at, **dict(zip(names, row, strict=True))}
            for at, (item_id, row) in enumerate(zip(_ids(), ITEMS, strict=True))
        ],
    )


def downgrade() -> None:
    """Sparks spent stay spent: the history keeps them."""
    bind = op.get_bind()
    # Whatever the administration added in the new categories goes too, or the old checks would refuse it.
    gone = "category = 'avatar' or access = 'premium' or id = any(:ids)"
    bind.execute(
        sa.text(
            f"delete from {S}.inventory_items where item_id in (select id from {S}.shop_items where {gone})"
        ),
        {"ids": _ids()},
    )
    bind.execute(sa.text(f"delete from {S}.shop_items where {gone}"), {"ids": _ids()})
    bind.execute(sa.text(f"update {S}.profiles set appearance = appearance - 'avatar'"))
    bind.execute(sa.text(f"update {S}.post_likes set kind = 'like' where kind not in ({OLD_REACTIONS})"))
    op.drop_table("promotions", schema=S)
    _check("post_likes", "kind", "kind", OLD_REACTIONS)
    _check("shop_items", "access", "access", OLD_ACCESS)
    _check("shop_items", "category", "category", OLD_CATEGORIES)
    op.drop_column("profiles", "premium_until", schema=S)
