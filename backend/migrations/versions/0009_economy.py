"""Sparks: wallets and their history, the cosmetics shop, inventories and what people wear.

The starting catalogue is added here so that every installation opens with a stocked shop. Afterwards the
administration manages it.
"""

import uuid
from datetime import UTC, datetime
from typing import Any

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None

S = "app"


def _moment(name: str, default: Any = None) -> sa.Column[datetime]:
    return sa.Column(
        name,
        sa.DateTime(timezone=True),
        server_default=sa.func.now() if default is None else default,
        nullable=False,
    )


def upgrade() -> None:
    op.add_column(
        "profiles",
        sa.Column("appearance", JSONB(), server_default=sa.text("'{}'"), nullable=False),
        schema=S,
    )

    op.create_table(
        "wallets",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("balance", sa.Integer(), server_default="0", nullable=False),
        _moment("updated_at"),
        sa.CheckConstraint("balance >= 0", name=op.f("ck_wallets_balance_not_negative")),
        sa.ForeignKeyConstraint(["user_id"], ["app.users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_wallets")),
        schema=S,
    )
    op.create_table(
        "wallet_transactions",
        sa.Column("id", sa.BigInteger(), sa.Identity(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("amount", sa.Integer(), nullable=False),
        sa.Column("balance_after", sa.Integer(), nullable=False),
        sa.Column("kind", sa.String(12), nullable=False),
        sa.Column("reason", sa.String(40), nullable=False),
        sa.Column("note", sa.String(300), server_default="", nullable=False),
        sa.Column("key", sa.String(120), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=True),
        _moment("created_at", sa.text("clock_timestamp()")),
        sa.CheckConstraint("amount <> 0", name=op.f("ck_wallet_transactions_amount_not_zero")),
        sa.CheckConstraint(
            "balance_after >= 0", name=op.f("ck_wallet_transactions_balance_after_not_negative")
        ),
        sa.CheckConstraint(
            "kind in ('reward', 'purchase', 'admin_grant', 'admin_deduct')",
            name=op.f("ck_wallet_transactions_kind"),
        ),
        sa.ForeignKeyConstraint(["user_id"], ["app.users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_wallet_transactions")),
        sa.UniqueConstraint("user_id", "key", name="uq_wallet_transactions_user_id"),
        schema=S,
    )
    op.create_index("ix_wallet_transactions_user_newest", "wallet_transactions", ["user_id", "id"], schema=S)

    op.create_table(
        "shop_media",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("content_type", sa.String(20), nullable=False),
        sa.Column("data", sa.LargeBinary(), nullable=False),
        _moment("created_at"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_shop_media")),
        schema=S,
    )
    items = op.create_table(
        "shop_items",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("slug", sa.String(60), nullable=False),
        sa.Column("category", sa.String(12), nullable=False),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("description", sa.String(300), server_default="", nullable=False),
        sa.Column("access", sa.String(10), nullable=False),
        sa.Column("price", sa.Integer(), server_default="0", nullable=False),
        sa.Column("rarity", sa.String(10), server_default="common", nullable=False),
        sa.Column("value", JSONB(), nullable=False),
        sa.Column("preview_id", sa.Uuid(), nullable=True),
        sa.Column("unlock_rule", sa.String(40), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("available_from", sa.DateTime(timezone=True), nullable=True),
        sa.Column("available_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("position", sa.Integer(), server_default="0", nullable=False),
        _moment("created_at"),
        _moment("updated_at"),
        sa.CheckConstraint(
            "category in ('theme', 'accent', 'font', 'background', 'badge', 'frame', 'icon', 'cover', "
            "'effect')",
            name=op.f("ck_shop_items_category"),
        ),
        sa.CheckConstraint("access in ('free', 'paid', 'exclusive')", name=op.f("ck_shop_items_access")),
        sa.CheckConstraint("rarity in ('common', 'rare', 'legendary')", name=op.f("ck_shop_items_rarity")),
        sa.CheckConstraint(
            "(access = 'paid' and price > 0) or (access <> 'paid' and price = 0)",
            name=op.f("ck_shop_items_price"),
        ),
        sa.ForeignKeyConstraint(["preview_id"], ["app.shop_media.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_shop_items")),
        sa.UniqueConstraint("slug", name=op.f("uq_shop_items_slug")),
        schema=S,
    )
    op.create_index("ix_shop_items_category", "shop_items", ["category", "position"], schema=S)
    op.create_index("ix_shop_items_preview_id", "shop_items", ["preview_id"], schema=S)

    op.create_table(
        "inventory_items",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("item_id", sa.Uuid(), nullable=False),
        sa.Column("source", sa.String(10), nullable=False),
        sa.Column("price_paid", sa.Integer(), server_default="0", nullable=False),
        _moment("acquired_at"),
        sa.CheckConstraint(
            "source in ('purchase', 'reward', 'grant')", name=op.f("ck_inventory_items_source")
        ),
        sa.ForeignKeyConstraint(["user_id"], ["app.users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["item_id"], ["app.shop_items.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("user_id", "item_id", name=op.f("pk_inventory_items")),
        schema=S,
    )
    op.create_index("ix_inventory_items_item", "inventory_items", ["item_id"], schema=S)

    op.bulk_insert(items, _catalogue())


def downgrade() -> None:
    for table in ("inventory_items", "shop_items", "shop_media", "wallet_transactions", "wallets"):
        op.drop_table(table, schema=S)
    op.drop_column("profiles", "appearance", schema=S)


def _theme(mode: str, colours: str) -> dict[str, str]:
    names = ("paper", "raised", "ink", "ink_quiet", "rule", "field", "margin", "on_margin", "success")
    values = colours.split()
    return {"mode": mode, **dict(zip((*names, "warning"), (f"#{v}" for v in values), strict=True))}


def _colours(colours: str) -> list[str]:
    return [f"#{value}" for value in colours.split()]


def _catalogue() -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []

    def add(
        slug: str,
        category: str,
        name: str,
        description: str,
        value: dict[str, Any],
        price: int = 0,
        *,
        rarity: str = "common",
        unlock: str | None = None,
        until: datetime | None = None,
    ) -> None:
        access = "exclusive" if unlock else "paid" if price else "free"
        rows.append(
            {
                "id": uuid.uuid5(uuid.NAMESPACE_URL, f"escapism:shop:{slug}"),
                "slug": slug,
                "category": category,
                "name": name,
                "description": description,
                "access": access,
                "price": price,
                "rarity": rarity,
                "value": value,
                "unlock_rule": unlock,
                "available_until": until,
                "position": len(rows),
            }
        )

    # Themes: paper raised ink quiet rule field accent on-accent success warning
    add(
        "theme-parchment",
        "theme",
        "Пергамент",
        "Теплий папір і чорнило кольору кави.",
        _theme("light", "f7f0e1 efe5d0 2f2418 645440 dccfb4 86745a 8a3b12 ffffff 2f5d34 73480a"),
    )
    add(
        "theme-midnight",
        "theme",
        "Північ",
        "Глибока синя ніч із холодним сяйвом.",
        _theme("dark", "0b1020 141b30 e6ecff a3aed0 28324e 6c7aa5 8fb4ff 0b1020 7fd1a8 e8c06a"),
        150,
    )
    add(
        "theme-forest",
        "theme",
        "Лісова стежка",
        "Світла тема з відтінками моху та кори.",
        _theme("light", "f3f6ef e6ecdf 1c2a1f 4c5d4f cfd9c8 6f806f 2f6b3c ffffff 23603a 755008"),
        200,
    )
    add(
        "theme-rose",
        "theme",
        "Трояндовий ранок",
        "М'яка рожева палітра для неквапних читань.",
        _theme("light", "fdf4f4 f8e8ea 3a1f2a 74505e ecd3d8 97727d 9e2b55 ffffff 26654a 7d4e07"),
        200,
    )
    add(
        "theme-ember",
        "theme",
        "Жарина",
        "Темна тепла тема: вогонь у каміні.",
        _theme("dark", "1a1210 261b17 f4e6dc bfa89a 41302a 8d7467 ff9d6e 1a1210 93cf9c f0bd5e"),
        300,
        rarity="rare",
    )
    add(
        "theme-velvet",
        "theme",
        "Фіолетовий оксамит",
        "Преміальна палітра сутінків і золота.",
        _theme("dark", "160f23 221834 eee6fb b6a8d1 392b55 8374a6 e6c15a 160f23 8ed3b0 f0b36a"),
        450,
        rarity="rare",
    )
    add(
        "theme-aurora",
        "theme",
        "Полярне сяйво",
        "Лише для тих, хто приходив сім днів поспіль.",
        _theme("dark", "07171a 0f2529 e2f7f3 99bdb9 1f3d42 5f8a8a 5ee6c4 07171a 8fe08f f2cd73"),
        rarity="legendary",
        unlock="streak",
    )

    # Accents: a second colour to combine with a theme: for light pages, then for dark ones.
    accents = [
        ("indigo", "Індиго", "3b4ba8 9daeff", 0),
        ("moss", "Мох", "386026 a4d488", 0),
        ("plum", "Слива", "7a2a70 e3a0da", 80),
        ("teal", "Бірюза", "0d6265 6fd6d8", 80),
        ("amber", "Бурштин", "8a4b00 f2b95c", 80),
    ]
    for key, name, pair, price in accents:
        light, dark = _colours(pair)
        add(
            f"accent-{key}",
            "accent",
            name,
            "Колір кнопок і посилань поверх будь-якої теми.",
            {"light": light, "dark": dark},
            price,
        )

    fonts: list[tuple[str, str, str, str, str, str, int]] = [
        ("literata", "Книжковий", "Літерата всюди, наче друкована сторінка.",
         "literata", "literata", "literata", 0),
        ("manrope", "Manrope", "Сучасний рівний гротеск.", "manrope", "manrope", "literata", 100),
        ("nunito", "Nunito", "Округлий і дружній.", "nunito", "nunito", "literata", 100),
        ("lora", "Lora", "Каліграфічна антиква для тексту.", "commissioner", "lora", "lora", 150),
        ("comfortaa", "Comfortaa", "Мʼякі геометричні заголовки.",
         "nunito", "comfortaa", "literata", 150),
        ("playfair", "Playfair", "Виразні журнальні заголовки.",
         "commissioner", "playfair", "literata", 200),
        ("jetbrains", "Друкарська машинка", "Моноширинний набір для чернеток.",
         "jetbrains", "jetbrains", "jetbrains", 200),
        ("unbounded", "Unbounded", "Широкі сміливі заголовки.", "manrope", "unbounded", "literata", 250),
    ]  # fmt: skip
    for key, name, description, interface, display, reading, price in fonts:
        value = {"interface": interface, "display": display, "reading": reading}
        add(f"font-{key}", "font", name, description, value, price)

    def background(slug: str, name: str, description: str, price: int = 0, **value: Any) -> None:
        rarity = "rare" if price >= 300 else "common"
        add(f"bg-{slug}", "background", name, description, value, price, rarity=rarity)

    background("dots", "Крапки", "Тихий крапковий папір.", kind="texture", pattern="dots")
    background("lines", "Лінійка", "Рядки шкільного зошита.", kind="texture", pattern="lines")
    background("grid", "Клітинка", "Креслярська сітка.", 60, kind="texture", pattern="grid")
    background("grain", "Зернистий папір", "Фактура старої книги.", 90, kind="texture", pattern="grain")
    background(
        "mist", "Ранковий туман", "Ніжний градієнт.", 150, kind="gradient", colours=_colours("7aa2ff f3a6c8")
    )
    background(
        "sea",
        "Морська гладь",
        "Прохолодний градієнт.",
        150,
        kind="gradient",
        colours=_colours("23b5b0 4f6df5"),
    )
    background("waves", "Хвилі", "Авторський малюнок чорнильних хвиль.", 300, kind="art", art="waves")
    background("dawn", "Світанок", "Сонце, що сходить за сторінкою.", 300, kind="art", art="dawn")
    background("peaks", "Вершини", "Гори у кілька шарів.", 350, kind="art", art="peaks")
    background("stars", "Сузір'я", "Зоряна карта мрійника.", 400, kind="art", art="constellation")

    def badge(
        slug: str,
        name: str,
        description: str,
        icon: str,
        shape: str,
        colours: str,
        price: int = 0,
        *,
        rarity: str = "common",
        shine: bool = False,
        unlock: str | None = None,
        until: datetime | None = None,
    ) -> None:
        value = {"icon": icon, "shape": shape, "colours": _colours(colours), "shine": shine}
        add(
            f"badge-{slug}",
            "badge",
            name,
            description,
            value,
            price,
            rarity=rarity,
            unlock=unlock,
            until=until,
        )

    badge("quill", "Перо", "Преміальний значок того, хто пише.", "feather", "circle", "3b4ba8 6d7fe0", 200)
    badge("star", "Зірка", "Преміальний значок із зіркою.", "star", "circle", "b7791f e0a53a", 300)
    badge("moon", "Місяць", "Для нічних читачів.", "moon", "diamond", "4c3a8f 8b6fd6", 350, rarity="rare")
    badge("gem", "Самоцвіт", "Рідкісний значок із блиском.", "gem", "shield", "0d7a8a 37b7c3", 700,
          rarity="rare", shine=True)  # fmt: skip
    badge("crown", "Корона", "Легендарний значок преміального акаунта.", "crown", "seal", "a86b00 f0c04a",
          1500, rarity="legendary", shine=True)  # fmt: skip
    badge("winter", "Перша зима", "Продається лише до кінця зими 2027 року.", "snowflake", "seal",
          "2563a8 7fc4ee", 500, rarity="rare", shine=True,
          until=datetime(2027, 3, 1, tzinfo=UTC))  # fmt: skip
    badge("flame", "Полум'я", "Сім днів поспіль.", "flame", "shield", "b23a1d f0803c",
          rarity="rare", unlock="streak")  # fmt: skip
    badge("first", "Дебют", "За перший опублікований твір.", "book", "circle", "2f6b3c 5aa469",
          unlock="first_work")  # fmt: skip
    badge("clover", "Щасливчик", "Головний приз щоденної лотереї.", "clover", "seal", "1f7a4d 6fd08c",
          rarity="legendary", shine=True, unlock="lottery")  # fmt: skip

    def frame(
        slug: str,
        name: str,
        style: str,
        colours: str,
        price: int = 0,
        *,
        rarity: str = "common",
        unlock: str | None = None,
    ) -> None:
        value = {"style": style, "colours": _colours(colours)}
        add(
            f"frame-{slug}",
            "frame",
            name,
            "Рамка довкола твого аватара.",
            value,
            price,
            rarity=rarity,
            unlock=unlock,
        )

    frame("ring", "Проста обводка", "ring", "7b869c")
    frame("dashed", "Пунктир", "dashed", "8d2731", 100)
    frame("double", "Подвійна", "double", "b7791f", 150)
    frame("gradient", "Веселкова", "gradient", "e0567a 8b6fd6 37b7c3", 300, rarity="rare")
    frame("glow", "Сяйво", "glow", "f0c04a", 500, rarity="rare")
    frame("readers", "Своє коло", "double", "2f6b3c 5aa469", rarity="rare", unlock="readers")

    for icon, name, price in [
        ("leaf", "Листок", 0),
        ("coffee", "Кава", 0),
        ("cat", "Кіт", 120),
        ("bird", "Пташка", 100),
        ("ghost", "Привид", 120),
        ("moon", "Півмісяць", 100),
        ("compass", "Компас", 150),
        ("key", "Ключ", 150),
    ]:
        add(f"icon-{icon}", "icon", name, "Значок замість ініціалів в аватарі.", {"icon": icon}, price)

    def cover(
        slug: str, name: str, pattern: str, colours: str, price: int = 0, unlock: str | None = None
    ) -> None:
        value = {"pattern": pattern, "colours": _colours(colours)}
        add(
            f"cover-{slug}",
            "cover",
            name,
            "Оформлення обкладинки твого профілю.",
            value,
            price,
            unlock=unlock,
        )

    cover("calm", "Спокій", "plain", "5b6b8c a7b4cf")
    cover("stripes", "Смуги", "stripes", "8d2731 d9777f", 100)
    cover("waves", "Припливи", "waves", "0d6265 6fd6d8", 200)
    cover("stars", "Зоряне небо", "stars", "171c3d 4c3a8f", 300)
    cover("arches", "Арки", "arches", "a86b00 f2d08a", 300)
    cover("shelf", "Власна полиця", "stripes", "4a2c17 b98a5e c9a227", unlock="five_works")

    add("effect-pulse", "effect", "Пульс", "Аватар м'яко мерехтить.", {"effect": "pulse"}, 300)
    add("effect-float", "effect", "Невагомість", "Аватар ледь погойдується.", {"effect": "float"}, 350)
    add(
        "effect-sparkle",
        "effect",
        "Іскри",
        "Маленькі іскри навколо аватара.",
        {"effect": "sparkle"},
        600,
        rarity="legendary",
    )
    return rows
