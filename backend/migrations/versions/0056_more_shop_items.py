"""A fourth collection for the shop, with bookplates as a new category: an ex libris with the person's
name on their profile. Nothing already owned or worn changes."""

import uuid
from typing import Any

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0056"
down_revision = "0054"
branch_labels = None
depends_on = None

S = "app"
OLD = (
    "'theme', 'accent', 'font', 'background', 'badge', 'frame', 'icon', 'cover', 'effect', 'paper', "
    "'avatar', 'style'"
)
FIRST_POSITION = 600


def _category(values: str) -> None:
    op.drop_constraint(op.f("ck_shop_items_category"), "shop_items", schema=S)
    op.create_check_constraint(
        op.f("ck_shop_items_category"), "shop_items", f"category in ({values})", schema=S
    )


def upgrade() -> None:
    _category(f"{OLD}, 'bookplate'")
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
    op.bulk_insert(items, catalogue())


def downgrade() -> None:
    bind = op.get_bind()
    # Bookplates added later by the administration go too, or the old check would refuse them.
    gone = "category = 'bookplate' or id = any(:ids)"
    ids = {"ids": [row["id"] for row in catalogue()]}
    bind.execute(
        sa.text(
            f"delete from {S}.inventory_items where item_id in (select id from {S}.shop_items where {gone})"
        ),
        ids,
    )
    bind.execute(sa.text(f"delete from {S}.shop_items where {gone}"), ids)
    bind.execute(sa.text(f"update {S}.profiles set appearance = appearance - 'bookplate'"))
    _category(OLD)


def _colours(colours: str) -> list[str]:
    return [f"#{value}" for value in colours.split()]


def _theme(mode: str, colours: str) -> dict[str, str]:
    names = ("paper", "raised", "ink", "ink_quiet", "rule", "field", "margin", "on_margin", "success")
    # The second main colour is optional.
    return {"mode": mode, **dict(zip((*names, "warning", "second"), _colours(colours), strict=False))}


def catalogue() -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []

    def add(
        slug: str,
        name: str,
        description: str,
        value: dict[str, Any],
        price: int,
        rarity: str = "common",
    ) -> None:
        prefix = slug.split("-")[0]
        rows.append(
            {
                "id": uuid.uuid5(uuid.NAMESPACE_URL, f"escapism:shop:{slug}"),
                "slug": slug,
                "category": {"bg": "background"}.get(prefix, prefix),
                "name": name,
                "description": description,
                "access": "paid",
                "price": price,
                "rarity": rarity,
                "value": value,
                "position": FIRST_POSITION + len(rows),
            }
        )

    # Themes: paper raised ink quiet rule field accent on-accent success warning [second accent]
    themes = [
        ("sepia", "Сепія", "Вицвіла світлина з родинного альбому.", "light",
         "f6eedf ebdfc8 33261a 5f4c37 d4c2a2 86704f 704214 ffffff 3a5a2c 6b4400", 150, "common"),
        ("steppe", "Ковиловий степ", "Сухі трави, полин і широкий обрій.", "light",
         "fbf8ea efead0 2a2812 5a5632 d8d0a2 7f7950 5a5800 ffffff 2e6130 754400 8a4a1c", 200, "common"),
        ("kalyna", "Калина", "Червоні грона на білому рушнику.", "light",
         "fdf6f3 f6e4de 2c1214 6b4246 e6c3bd 91686a b3122b ffffff 2f5d34 704600", 250, "common"),
        ("chornobryvtsi", "Чорнобривці", "Помаранчеві квіти під бабусиною хатою.", "light",
         "fff8ec fbe8c8 2e1a08 684a2a ebcf9c 8d6b3e a34100 ffffff 3c6120 704900 8a1d2e", 300, "rare"),
        ("lavender", "Лавандове поле", "Бузкові ряди до самого обрію.", "light",
         "f8f6fd ebe6f8 231a3d 5a4f7d d3caec 7d70a6 5b3fb0 ffffff 2b6148 6d4a00", 300, "rare"),
        ("orchard", "Вишневий сад", "Білий цвіт і темні стиглі вишні.", "light",
         "fbf4f6 f3e1e7 33131f 6f4554 e6c2ce 93697a 8c1238 ffffff 2d5e3c 704700 6b2f8a", 300, "rare"),
        ("frost", "Морозне вікно", "Крижані візерунки й блакитний ранок.", "light",
         "f4fafd e1eff6 10283a 446176 bcd7e4 64869a 0b5a86 ffffff 1f6148 6a4b00 4d46a8", 300, "rare"),
        ("coffee", "Опівнічна кава", "Темне обсмаження й бурштинове світло лампи.", "dark",
         "1b1411 281e19 f3e7dc c1aa99 453429 8d7261 e0a872 1b1411 a3cf9b edc06a", 300, "rare"),
        ("garnet", "Гранат", "Рубінові зерна в темній шкірці.", "dark",
         "1d0a10 2b121a fde8ec cfa3ad 4f2531 97636f ff8a9a 1d0a10 9bd6a0 f4c36b ffb07a", 350, "rare"),
        ("lanterns", "Ліхтарі на бруківці", "Мокра вулиця старого міста після дощу.", "dark",
         "12161f 1c2230 eef0f6 a9b1c4 333d52 75809a ffc46b 12161f 8fd8a8 ffb27a ff9f7a", 400, "rare"),
        ("mavka", "Мавчин ліс", "Мох, папороть і зелене світло між стовбурів.", "dark",
         "0f1a14 17261d e4f2e4 a5bfa9 2c4534 6a8a72 8fd694 0f1a14 a7e3a0 edc46c c9e265", 450, "epic"),
        ("observatory", "Обсерваторія", "Зоряна карта, індиго й тиша під куполом.", "dark",
         "0c0f24 161a38 e8e9ff a9add8 2c3266 7479b0 b3a4ff 0c0f24 86dcb2 f2cd7a 8fd0ff", 550, "epic"),
        ("manuscript", "Ілюмінований рукопис", "Велень, лазурит і кіноварні буквиці.", "light",
         "f9f1dc efe3c2 2a1c10 5e4a32 dcc797 86704a 1f4a9c ffffff 2c5b32 6b4500 a3201f", 650, "epic"),
    ]  # fmt: skip
    for key, name, description, mode, colours, price, rarity in themes:
        add(f"theme-{key}", name, description, _theme(mode, colours), price, rarity)

    for key, name, pair, price in [
        ("cherry", "Вишня", "9b1b3c ffa3b8", 100),
        ("sky", "Небо", "0b5f8f 8fd3ff", 100),
        ("olive", "Олива", "5a5a10 d3d37a", 100),
        ("copper", "Мідь", "93430f f5b083", 120),
    ]:
        light, dark = _colours(pair)
        value = {"light": light, "dark": dark}
        add(f"accent-{key}", name, "Колір кнопок і посилань поверх будь-якої теми.", value, price)
    for key, name, colours, price, rarity in [
        ("meadow", "Лука", "2f6a20 0d6265 b5e08a 7fe0d0", 220, "rare"),
        ("dusk", "Сутінки", "4a3fae a32468 b0a6ff ff9fc9", 220, "rare"),
        ("autumn", "Осінь", "9a3c00 8a1d2e ffbf7a ff9d95", 220, "rare"),
    ]:
        names = ("light", "light_second", "dark", "dark_second")
        value = dict(zip(names, _colours(colours), strict=True))
        description = "Перелив двох кольорів: кнопки, заголовки й лінії."
        add(f"accent-{key}", name, description, value, price, rarity)

    # Faces: interface, titles, reading; then how titles are set.
    fonts = [
        ("ebgaramond", "Гарамон", "Книжкова антиква для довгих романів.",
         "commissioner", "ebgaramond", "ebgaramond", "plain", 180, "common"),
        ("philosopher", "Філософ", "Спокійні заголовки з легким вигином.",
         "nunito", "philosopher", "literata", "plain", 180, "common"),
        ("kurale", "Казкар", "М'які літери, якими починають казку.",
         "nunito", "kurale", "lora", "plain", 200, "common"),
        ("neucha", "Нотатки на полях", "Швидкий почерк олівцем усюди, де читаєш.",
         "nunito", "neucha", "neucha", "plain", 220, "rare"),
        ("badscript", "Лист без адреси", "Рукописні заголовки, книжковий текст.",
         "nunito", "badscript", "literata", "plain", 220, "rare"),
        ("lobster", "Вивіска кав'ярні", "Жирний пензель над дверима на розі.",
         "nunito", "lobster", "nunito", "plain", 250, "rare"),
        ("forum", "Мармуровий напис", "Античні пропорції й багато повітря.",
         "commissioner", "forum", "ebgaramond", "airy", 280, "rare"),
    ]  # fmt: skip
    for key, name, description, interface, display, reading, title, price, rarity in fonts:
        value = {"interface": interface, "display": display, "reading": reading, "title": title}
        add(f"font-{key}", name, description, value, price, rarity)

    for key, name, description, price, rarity in [
        ("index", "Картотека", "Картки з бібліотечної шухляди, складені стосом.", 200, "common"),
        ("arch", "Аркада", "Картки, заокруглені вгорі, мов вікна галереї.", 300, "rare"),
        ("airmail", "Авіапошта", "Смугаста облямівка конверта здалеку.", 350, "rare"),
    ]:
        add(f"style-{key}", name, description, {"shape": key}, price, rarity)

    for key, name, description, colours, price, rarity in [
        ("moons", "Фази місяця", "Від молодика до повні.", "7a78b8", 150, "common"),
        ("quills", "Пір'їни", "Пера, що лишилися від чернеток.", "6b7fa3 a98a5c", 150, "common"),
        ("leaves", "Листопад", "Кленове й дубове листя на стежці.", "c8553d e09f3e", 180, "common"),
        ("snowflakes", "Сніжинки", "Тихий візерунок для зимового читання.", "5b9bc4 8db8d8", 180, "common"),
    ]:
        value = {"kind": "texture", "pattern": key, "colours": _colours(colours)}
        add(f"bg-{key}", name, description, value, price, rarity)
    for key, name, description, colours, price, rarity in [
        ("heather", "Верес", "Бузкові й рожеві плями на пагорбах.", "b388eb f7aef8 8093f1", 250, "common"),
        ("syrup", "Вишневий сироп", "Густі теплі барви, що повільно пливуть.", "ff8fa3 ffb703 c9184a",
         400, "rare"),
    ]:  # fmt: skip
        value = {"kind": "mesh", "colours": _colours(colours), "motion": rarity != "common"}
        add(f"bg-{key}", name, description, value, price, rarity)
    for key, name, description, moving, price, rarity in [
        ("bookshelf", "Книжкова шафа", "Полиці з корінцями на всю стіну.", False, 400, "rare"),
        ("lighthouse", "Маяк", "Промінь над нічною затокою.", False, 450, "rare"),
        ("winter", "Зимова ніч", "Хатинка під снігом, і сніг усе йде.", True, 550, "rare"),
        ("fireflies", "Світлячки", "Літня галявина, що блимає вогниками.", True, 650, "epic"),
    ]:
        add(f"bg-{key}", name, description, {"kind": "art", "art": key, "motion": moving}, price, rarity)

    for key, name, description, colours, texture, edge, price, rarity in [
        ("herbarium", "Аркуш гербарію", "Зеленкуватий папір, що пам'ятає літо.",
         "e9ecd2 232b14 b7c08c", "grain", "torn", 120, "common"),
        ("lilac", "Бузковий листок", "Рядки, що пахнуть травнем.",
         "eee4ff 2a1650 c3acec", "ruled", "deckle", 120, "common"),
        ("graph", "Міліметрівка", "Точний аркуш для складних сюжетів.",
         "fff4ec 3a1a10 f0b79c", "grid", "straight", 120, "common"),
        ("telegram", "Телеграма", "Коротко. Терміново. Крапка.",
         "f2e3b6 221a08 c9b176", "ruled", "straight", 150, "common"),
        ("vellum", "Велень", "Тонка шкіра, на якій писали літописи.",
         "f3e6c8 2c1c0c cdb58a", "plain", "burnt", 250, "rare"),
        ("coal", "Вугільний аркуш", "Світлі слова на майже чорному.",
         "23252b f3f1ea 454a56", "dots", "deckle", 220, "rare"),
    ]:  # fmt: skip
        sheet = dict(zip(("paper", "ink", "line"), _colours(colours), strict=True))
        add(f"paper-{key}", name, description, {**sheet, "texture": texture, "edge": edge}, price, rarity)

    for key, name, pattern, colours, price, rarity in [
        ("winter", "Зимове небо", "stars", "23395b 6c91bf", 200, "common"),
        ("kalyna", "Калинове гроно", "petals", "f6d5cf d64550 9b1b30", 250, "common"),
        ("scales", "Русалчин хвіст", "scales", "0f5e6e 3fb8a9 c8f4e4", 300, "rare"),
        ("books", "Корінці книжок", "books", "6d2e2e 274c5b d9a441", 350, "rare"),
    ]:
        value = {"pattern": pattern, "colours": _colours(colours)}
        add(f"cover-{key}", name, "Оформлення обкладинки твого профілю.", value, price, rarity)

    for key, name, style, colours, price, rarity in [
        ("kalyna", "Калинова гілка", "double", "b3122b 2f6b3c", 200, "common"),
        ("pearls", "Перли", "pearls", "e9e2d6 b9a88f", 350, "rare"),
        ("candle", "Свічка", "aura", "ffb347 ff6b35", 500, "rare"),
        ("emerald", "Смарагд", "gold", "2fbf8f 0b5d47 d6ffe9", 700, "epic"),
    ]:
        value = {"style": style, "colours": _colours(colours)}
        add(f"frame-{key}", name, "Рамка довкола твого аватара.", value, price, rarity)

    for key, name, description, price, rarity in [
        ("ripple", "Відлуння", "Кола розходяться, мов від сказаного слова.", 400, "rare"),
        ("snow", "Перший сніг", "Сніжинки повільно падають довкола.", 500, "rare"),
        ("petals", "Вишневий цвіт", "Пелюстки кружляють і опадають.", 700, "epic"),
    ]:
        add(f"effect-{key}", name, description, {"effect": key}, price, rarity)

    for key, name, glyph, colours, price in [
        ("hedgehog", "Їжачок", "🦔", "e7d3b1 b98b5e", 200),
        ("bee", "Бджола", "🐝", "fff3b0 f6bd60", 200),
        ("frog", "Жаба-критикиня", "🐸", "d8f3dc 74c69d", 200),
        ("turtle", "Неквапний читач", "🐢", "caf0f8 52b69a", 200),
        ("maple", "Кленовий лист", "🍁", "ffe8d6 f4a261", 200),
        ("strawberry", "Полуничка", "🍓", "ffe5ec ff8fab", 200),
        ("cactus", "Кактус", "🌵", "fde2c8 f2b880", 200),
        ("coffee", "Чашка кави", "☕", "ede0d4 b08968", 200),
        ("books", "Стос книжок", "📚", "dfe7fd 8e9aef", 250),
        ("deer", "Карпатський олень", "🦌", "d8e2dc 588157", 250),
        ("raccoon", "Нічний єнот", "🦝", "5c677d 1d2d44", 250),
        ("panda", "Панда", "🐼", "d9ed92 76c893", 250),
    ]:
        value = {"glyph": glyph, "colours": _colours(colours)}
        add(f"avatar-{key}", name, "Малюнок замість ініціалів.", value, price)

    for key, name, description, icon, border, colours, price, rarity in [
        ("quill", "Екслібрис «Перо»", "Для тих, хто читає з олівцем.",
         "feather", "double", "f7f0e1 3a2412", 150, "common"),
        ("cat", "Екслібрис «Кіт»", "Ця книжка належить коту. І трохи тобі.",
         "cat", "oval", "f4ecdf 2b2b33", 150, "common"),
        ("key", "Екслібрис «Ключ»", "Відмикає всі прочитані світи.",
         "key", "stamp", "f3ead6 5a1a1a", 200, "common"),
        ("leaf", "Екслібрис «Гербарій»", "Листок, забутий між сторінками.",
         "leaf", "arch", "eef4e6 1f4028", 200, "common"),
        ("compass", "Екслібрис «Мандрівник»", "Для читачів, які не сидять на місці.",
         "compass", "oval", "e6eef6 16324f", 250, "rare"),
        ("moon", "Екслібрис «Нічний читач»", "Ще один розділ, і спати.",
         "moon", "arch", "1a1d3a efe6c2", 300, "rare"),
        ("bird", "Екслібрис «Синиця»", "Поштова марка з пташкою.",
         "bird", "stamp", "e3f1f7 173a5e", 300, "rare"),
        ("crown", "Екслібрис «Родова бібліотека»", "Золото на темному сап'яні.",
         "crown", "double", "3a0d18 f0cf86", 500, "epic"),
    ]:  # fmt: skip
        paper, ink = _colours(colours)
        value = {"icon": icon, "border": border, "paper": paper, "ink": ink}
        add(f"bookplate-{key}", name, description, value, price, rarity)

    return rows
