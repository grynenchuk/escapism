"""Premium styles: two more rarities, and a second collection of themes, backgrounds, badges, frames,
covers, emblems and effects. Some of them are never sold: they are won on the wheel of fortune."""

import uuid
from typing import Any

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None

S = "app"
OLD_RARITIES = "rarity in ('common', 'rare', 'legendary')"
NEW_RARITIES = "rarity in ('common', 'rare', 'epic', 'legendary', 'mythic')"
FIRST_POSITION = 100


def upgrade() -> None:
    op.drop_constraint(op.f("ck_shop_items_rarity"), "shop_items", schema=S)
    op.create_check_constraint(op.f("ck_shop_items_rarity"), "shop_items", NEW_RARITIES, schema=S)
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
        sa.column("unlock_rule", sa.String()),
        sa.column("position", sa.Integer()),
        schema=S,
    )
    op.bulk_insert(items, catalogue())


def downgrade() -> None:
    slugs = [row["slug"] for row in catalogue()]
    bind = op.get_bind()
    ids = [row["id"] for row in catalogue()]
    bind.execute(sa.text(f"delete from {S}.inventory_items where item_id = any(:ids)"), {"ids": ids})
    bind.execute(sa.text(f"delete from {S}.shop_items where slug = any(:slugs)"), {"slugs": slugs})
    bind.execute(
        sa.text(f"update {S}.shop_items set rarity = 'legendary' where rarity in ('epic', 'mythic')")
    )
    op.drop_constraint(op.f("ck_shop_items_rarity"), "shop_items", schema=S)
    op.create_check_constraint(op.f("ck_shop_items_rarity"), "shop_items", OLD_RARITIES, schema=S)


def _theme(mode: str, colours: str) -> dict[str, str]:
    names = ("paper", "raised", "ink", "ink_quiet", "rule", "field", "margin", "on_margin", "success")
    values = colours.split()
    return {"mode": mode, **dict(zip((*names, "warning"), (f"#{v}" for v in values), strict=True))}


def _colours(colours: str) -> list[str]:
    return [f"#{value}" for value in colours.split()]


def catalogue() -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []

    def add(
        slug: str,
        category: str,
        name: str,
        description: str,
        value: dict[str, Any],
        price: int = 0,
        rarity: str = "common",
        unlock: str | None = None,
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
                "position": FIRST_POSITION + len(rows),
            }
        )

    # Themes: paper raised ink quiet rule field accent on-accent success warning
    themes = [
        ("noir", "Чорнило й золото", "Глибокий чорний оксамит і золоті акценти.", "dark",
         "0c0b0a 17150f f3ead2 bdb291 332d1f 8a7d58 e9c46a 0c0b0a 8fd19e f4b860", 900, "epic"),
        ("sakura", "Сакура", "Ніжний весняний папір із вишневим відтінком.", "light",
         "fff6f8 fbe9ee 3b1d29 7a4f60 f1d5de a27887 b0245a ffffff 2b6a4b 7f4c06", 400, "rare"),
        ("abyss", "Глибина", "Океанська ніч із бірюзовим світлом.", "dark",
         "061418 0d2228 dff6f6 94bcbd 1c3b42 5b8a8d 45d4c9 061418 8fe0a8 f0c76a", 400, "rare"),
        ("dune", "Дюна", "Пісок, полуденне сонце й теракота.", "light",
         "faf4ea f2e7d5 2e2216 6a5642 e3d3b8 8e7a5f 9c3d14 ffffff 2f6339 744a08", 300, "common"),
    ]  # fmt: skip
    for key, name, description, mode, colours, price, rarity in themes:
        add(f"theme-{key}", "theme", name, description, _theme(mode, colours), price, rarity)

    accents = [
        ("ruby", "Рубін", "a4133c ff8fa3", 120),
        ("sapphire", "Сапфір", "1d4ed8 93b4ff", 120),
        ("gold", "Золото", "805600 f5c542", 200),
        ("lavender", "Лаванда", "6d28d9 c4b5fd", 120),
    ]
    for key, name, pair, price in accents:
        light, dark = _colours(pair)
        add(f"accent-{key}", "accent", name, "Колір кнопок і посилань поверх будь-якої теми.",
            {"light": light, "dark": dark}, price, "rare" if price >= 200 else "common")  # fmt: skip

    def background(slug: str, name: str, description: str, price: int, rarity: str, **value: Any) -> None:
        unlock = value.pop("unlock", None)
        add(f"bg-{slug}", "background", name, description, value, price, rarity, unlock)

    background("diagonal", "Скісна лінія", "Тонкі діагоналі, як на кресленні.", 60, "common",
               kind="texture", pattern="diagonal")  # fmt: skip
    background("cross", "Вишивка", "Ледь помітний хрестик.", 80, "common", kind="texture", pattern="cross")
    background("hex", "Соти", "Медові соти під текстом.", 120, "common", kind="texture", pattern="hex")
    background("checks", "Шотландка", "Тепла клітина пледа.", 120, "common", kind="texture", pattern="checks")
    background("mint", "М'ятний ранок", "Свіжий тихий градієнт.", 200, "common",
               kind="mesh", colours=_colours("80ed99 57cc99 38a3a5"))  # fmt: skip
    background("sunset", "Захід сонця", "Живі теплі вогні, що повільно пливуть.", 350, "rare",
               kind="mesh", colours=_colours("ff7a59 f72585 7209b7"), motion=True)  # fmt: skip
    background("lagoon", "Лагуна", "Бірюза, синь і фіалка в русі.", 350, "rare",
               kind="mesh", colours=_colours("00c2a8 3a86ff 8338ec"), motion=True)  # fmt: skip
    background("city", "Нічне місто", "Вікна, що світяться до ранку.", 400, "rare", kind="art", art="city")
    background("forest", "Карпатський ліс", "Смереки у кілька шарів туману.", 400, "rare",
               kind="art", art="forest")  # fmt: skip
    background("rain", "Дощ за вікном", "Повільні краплі для затишного читання.", 450, "rare",
               kind="art", art="rain", motion=True)  # fmt: skip
    background("sakura", "Сакура", "Пелюстки, що падають на сторінку.", 500, "rare",
               kind="art", art="sakura", motion=True)  # fmt: skip
    background("ocean", "Океан", "Глибина й світло крізь воду.", 500, "rare",
               kind="art", art="ocean", motion=True)  # fmt: skip
    background("aurora", "Північне сяйво", "Зелені й фіолетові стрічки неба.", 600, "epic",
               kind="art", art="aurora", motion=True)  # fmt: skip
    background("nebula", "Туманність", "Космічний пил і нові зорі.", 700, "epic",
               kind="art", art="nebula", motion=True)  # fmt: skip
    background("gold", "Золотий пил", "Розкіш теплого золота, що мерехтить.", 800, "epic",
               kind="mesh", colours=_colours("f5c542 ff9f1c e76f51"), motion=True)  # fmt: skip
    background("galaxy", "Галактика", "Спіраль зір для найвідданіших мрійників.", 1200, "legendary",
               kind="art", art="galaxy", motion=True)  # fmt: skip
    background("vortex", "Вир фортуни", "Лише з колеса фортуни.", 0, "mythic", kind="mesh",
               colours=_colours("f72585 7209b7 3a0ca3 4cc9f0"), motion=True, unlock="wheel")  # fmt: skip

    def badge(slug: str, name: str, description: str, price: int, rarity: str, **value: Any) -> None:
        unlock = value.pop("unlock", None)
        value["colours"] = _colours(value["colours"])
        value.setdefault("shine", False)
        value.setdefault("finish", "flat")
        add(f"badge-{slug}", "badge", name, description, value, price, rarity, unlock)

    badge("lyre", "Ліра", "Для тих, хто чує ритм рядка.", 250, "common",
          icon="music", shape="circle", colours="2b59c3 5fa8ff", finish="glass")  # fmt: skip
    badge("palette", "Палітра", "Для художників слова.", 250, "common",
          icon="palette", shape="squircle", colours="d9480f ffa94d", finish="glass")  # fmt: skip
    badge("heart", "Серце читача", "Для тих, хто читає серцем.", 300, "rare",
          icon="heart", shape="heart", colours="e63946 ff8fab", finish="glass", shine=True)  # fmt: skip
    badge("rocket", "Ракета", "Злет до перших читачів.", 400, "rare",
          icon="rocket", shape="hexagon", colours="3a86ff 8338ec", finish="glass", shine=True)  # fmt: skip
    badge("crane", "Журавлик", "Паперовий журавлик: легкість і мрія.", 500, "rare",
          icon="origami", shape="squircle", colours="f72585 4cc9f0", finish="glass", shine=True)  # fmt: skip
    badge("rainbow", "Веселка", "Голографічний значок, що міняє колір.", 700, "epic",
          icon="rainbow", shape="squircle", colours="f72585 4cc9f0 f5c542", finish="holo")  # fmt: skip
    badge("gold-star", "Золота зірка", "Полірований метал і блиск.", 900, "epic",
          icon="star", shape="star", colours="f5c542 b8860b", finish="metal", shine=True)  # fmt: skip
    badge("wand", "Чарівник слова", "Легендарна голограма для майстрів.", 1200, "legendary",
          icon="wand", shape="star", colours="7209b7 f72585 4cc9f0", finish="holo", shine=True)  # fmt: skip
    badge("infinity", "Нескінченність", "Найрідкісніший значок у крамниці.", 2500, "mythic",
          icon="infinity", shape="hexagon", colours="f5c542 f72585 4cc9f0", finish="holo",
          shine=True)  # fmt: skip
    badge("trophy", "Улюбленець фортуни", "Головний приз колеса фортуни.", 0, "legendary",
          icon="trophy", shape="seal", colours="f5c542 b8860b", finish="metal", shine=True,
          unlock="wheel")  # fmt: skip

    def frame(slug: str, name: str, style: str, colours: str, price: int, rarity: str,
              unlock: str | None = None) -> None:  # fmt: skip
        value = {"style": style, "colours": _colours(colours)}
        add(f"frame-{slug}", "frame", name, "Рамка довкола твого аватара.", value, price, rarity, unlock)

    frame("neon", "Неон", "neon", "4cc9f0 f72585", 400, "rare")
    frame("aura", "Аура", "aura", "8338ec 3a86ff", 600, "rare")
    frame("gold", "Золото", "gold", "f5c542 b8860b fff1b8", 700, "epic")
    frame("holo", "Голограма", "holo", "f72585 4cc9f0 f5c542", 900, "epic")
    frame("orbit", "Орбіта", "orbit", "f5c542 4cc9f0", 1500, "legendary")
    frame("fortune", "Колесо удачі", "holo", "f5c542 f72585 7209b7", 0, "mythic", unlock="wheel")

    for icon, name, price in [
        ("music", "Нота", 150),
        ("palette", "Палітра", 150),
        ("mountain", "Гора", 150),
        ("rocket", "Ракета", 200),
        ("wand", "Чарівна паличка", 250),
        ("rainbow", "Веселка", 250),
        ("infinity", "Нескінченність", 300),
        ("trophy", "Кубок", 300),
    ]:
        add(f"icon-{icon}", "icon", name, "Значок замість ініціалів в аватарі.", {"icon": icon}, price)

    for slug, name, pattern, colours, price, rarity in [
        ("grid", "Креслення", "grid", "0b3954 087e8b bfd7ea", 200, "common"),
        ("watercolour", "Акварель", "mesh", "ff9a8b ff6a88 a18cd1", 300, "common"),
        ("petals", "Пелюстки", "petals", "ffd6e0 ff8fab c9184a", 350, "rare"),
        ("aurora", "Сяйво", "aurora", "0b1d3a 2ec4b6 8338ec", 400, "rare"),
        ("rays", "Промені", "rays", "f5c542 ff7a00 9d0208", 500, "epic"),
    ]:
        value = {"pattern": pattern, "colours": _colours(colours)}
        add(f"cover-{slug}", "cover", name, "Оформлення обкладинки твого профілю.", value, price, rarity)

    for effect, name, description, price, rarity in [
        ("glint", "Відблиск", "Світло пробігає по аватару.", 450, "rare"),
        ("halo", "Німб", "Тепле сяйво довкола.", 700, "epic"),
        ("embers", "Жарини", "Іскри піднімаються вгору.", 800, "epic"),
        ("orbit", "Супутник", "Маленька зірка кружляє довкола.", 900, "epic"),
        ("aurora", "Сяйво", "Переливи північного неба.", 1500, "legendary"),
    ]:
        add(f"effect-{effect}", "effect", name, description, {"effect": effect}, price, rarity)

    return rows
