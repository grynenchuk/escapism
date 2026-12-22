"""A richer shop: page styles as a new category, and a third collection for every taste, from an old
printed book to pop art. Nothing already owned or worn changes."""

import uuid
from typing import Any

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0045"
down_revision = "0044"
branch_labels = None
depends_on = None

S = "app"
OLD = (
    "'theme', 'accent', 'font', 'background', 'badge', 'frame', 'icon', 'cover', 'effect', 'paper', 'avatar'"
)
FIRST_POSITION = 400


def _category(values: str) -> None:
    op.drop_constraint(op.f("ck_shop_items_category"), "shop_items", schema=S)
    op.create_check_constraint(
        op.f("ck_shop_items_category"), "shop_items", f"category in ({values})", schema=S
    )


def upgrade() -> None:
    _category(f"{OLD}, 'style'")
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
    rows = catalogue()
    # Styles added later by the administration go too, or the old check would refuse them.
    gone = "category = 'style' or id = any(:ids)"
    ids = {"ids": [row["id"] for row in rows]}
    bind.execute(
        sa.text(
            f"delete from {S}.inventory_items where item_id in (select id from {S}.shop_items where {gone})"
        ),
        ids,
    )
    bind.execute(sa.text(f"delete from {S}.shop_items where {gone}"), ids)
    bind.execute(sa.text(f"update {S}.profiles set appearance = appearance - 'style'"))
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
        rows.append(
            {
                "id": uuid.uuid5(uuid.NAMESPACE_URL, f"escapism:shop:{slug}"),
                "slug": slug,
                "category": {"bg": "background"}.get(slug.split("-")[0], slug.split("-")[0]),
                "name": name,
                "description": description,
                "access": "paid" if price else "free",
                "price": price,
                "rarity": rarity,
                "value": value,
                "position": FIRST_POSITION + len(rows),
            }
        )

    for key, name, description, price, rarity in [
        ("classic", "Класична книга", "Прямі кути, подвійні лінійки й орнамент під заголовком.", 0, "common"),
        ("soft", "М'які форми", "Усе округле: кнопки, картки й поля з легкою тінню.", 0, "common"),
        ("airy", "Повітря", "Майже без ліній: лише текст і простір.", 80, "common"),
        ("stitched", "Шиття", "Пунктирні шви довкола карток і кнопок.", 150, "common"),
        ("comic", "Комікс", "Товсті контури й тверді тіні, як у мальописі.", 250, "rare"),
        ("vivid", "Акварельні плями", "Картки й заголовки, підфарбовані кольорами теми.", 300, "rare"),
        ("glass", "Матове скло", "Напівпрозорі картки з відблиском. Гарно поверх фону.", 400, "rare"),
        ("neon", "Неонова вивіска", "Лінії, кнопки й заголовки світяться.", 500, "epic"),
        ("gilded", "Позолота", "Золоті рамки й золоте тиснення заголовків.", 700, "epic"),
    ]:
        add(f"style-{key}", name, description, {"shape": key}, price, rarity)

    # Themes: paper raised ink quiet rule field accent on-accent success warning [second accent]
    themes = [
        ("gazette", "Газета", "Чорне на білому й червона рубрика.", "light",
         "fafaf7 ecece6 111111 4a4a4a c6c6be 707070 8a1010 ffffff 245c35 6b4a00", 100, "common"),
        ("bordeaux", "Бордо", "Стара палітурка й кремовий папір.", "light",
         "fbf5ef f3e6dc 2b1216 674548 dfc8bd 8a6a65 7b1128 ffffff 2c5b36 6f4708", 200, "common"),
        ("inkwell", "Чорнильниця", "Холодний папір і синє чорнило.", "light",
         "f6f7fb e6e9f4 141b33 4a5473 c9d0e5 6d7798 1f2f7a ffffff 1f5c45 6b4a06", 200, "common"),
        ("library", "Бібліотека", "Зелене сукно, дерево й латунна лампа.", "dark",
         "14201a 1d2d25 efe6d0 b9b394 33473b 84906f d9b35c 14201a 9ed49a f0b860", 350, "rare"),
        ("candy", "Льодяник", "Рожеве, бузкове й дуже солодке.", "light",
         "fff0fa ffdcf2 3a1030 6d3a62 f5b8de a35c8a b0126b ffffff 1f6143 734600 6a2fd0", 300, "rare"),
        ("citrus", "Цитрус", "Лимон, помаранч і листок м'яти.", "light",
         "fffbe2 fff0b0 2e2600 5f5312 ead37a 857628 a83600 ffffff 2f6212 6f4a00 3a6200", 300, "rare"),
        ("tropic", "Тропіки", "Бірюзова вода й квітка гібіскуса.", "light",
         "e6fbf7 c8f2ea 06302c 2b5a54 98dacf 4a857d 00635a ffffff 1c6033 6a4a00 b0125a", 350, "rare"),
        ("sunflower", "Соняхи", "Синє небо над жовтим полем.", "light",
         "fff9e0 ffeca0 1b2a4a 46526e e8cb68 767a87 0b4fa3 ffffff 24602e 6e4a00 7a4a00", 350, "rare"),
        ("popart", "Попарт", "Жовте, червоне й синє без жодного сорому.", "light",
         "fff6cf ffe14d 14110a 453d1e d9b81a 7d6c1c b00016 ffffff 1a5426 5f3f00 0b3aa8", 500, "epic"),
        ("synthwave", "Синтвейв", "Неонова ніч вісімдесятих.", "dark",
         "1a0b2e 2a1248 fbe9ff c9a6e0 4f2a7a 9a6cc4 ff6ad5 1a0b2e 7df0b8 ffd166 4fe3ff", 600, "epic"),
        ("peacock", "Павич", "Смарагд, глибока синь і золоте вічко.", "dark",
         "04212b 08323f e6fbff 9cc8d2 1a4f5e 5d97a4 ffb347 04212b 8be8a8 ffd56b 4fe0d0", 600, "epic"),
    ]  # fmt: skip
    for key, name, description, mode, colours, price, rarity in themes:
        add(f"theme-{key}", name, description, _theme(mode, colours), price, rarity)

    for key, name, pair, price in [
        ("ink", "Чорнило", "1f2937 dfe6f3", 60),
        ("coral", "Корал", "b3372a ff9d8c", 100),
        ("lime", "Лайм", "466600 c3ea5a", 100),
    ]:
        light, dark = _colours(pair)
        value = {"light": light, "dark": dark}
        add(f"accent-{key}", name, "Колір кнопок і посилань поверх будь-якої теми.", value, price)
    for key, name, colours, price, rarity in [
        ("sunset", "Захід сонця", "b3261e 8e24aa ffb26b ff8fc0", 220, "rare"),
        ("wave", "Морська хвиля", "00598a 0b6b45 7cc7ff 7df0c8", 220, "rare"),
        ("berry", "Ягідний мус", "a3195b 5b2bbf ff9ecb c3a6ff", 220, "rare"),
        ("prism", "Призма", "b5124f 1a4fd0 ffd166 7be0ff", 400, "epic"),
    ]:
        names = ("light", "light_second", "dark", "dark_second")
        value = dict(zip(names, _colours(colours), strict=True))
        description = "Перелив двох кольорів: кнопки, заголовки й лінії."
        add(f"accent-{key}", name, description, value, price, rarity)

    # Faces: interface, titles, reading; then how titles are set.
    fonts = [
        ("cormorant", "Шляхетний", "Тонка антиква для класики й сонетів.",
         "commissioner", "cormorant", "cormorant", "italic", 150, "common"),
        ("oldstandard", "Старий друк", "Наче том із бабусиної шафи.",
         "oldstandard", "oldstandard", "oldstandard", "plain", 150, "common"),
        ("oswald", "Передовиця", "Високі газетні заголовки великими літерами.",
         "manrope", "oswald", "lora", "caps", 180, "common"),
        ("yeseva", "Літературний салон", "Жіночні контрастні заголовки.",
         "commissioner", "yeseva", "lora", "plain", 180, "common"),
        ("caveat", "Щоденник", "Рукописні заголовки й тексти, наче від руки.",
         "nunito", "caveat", "caveat", "bold", 200, "common"),
        ("marck", "Перо й чорнило", "Каліграфічні заголовки, книжковий текст.",
         "nunito", "marck", "literata", "plain", 220, "rare"),
        ("pacifico", "Листівка", "Соковиті заголовки з літнього пляжу.",
         "nunito", "pacifico", "nunito", "plain", 220, "rare"),
        ("amatic", "Мальована афіша", "Високі літери, виведені пензликом.",
         "balsamiq", "amatic", "balsamiq", "bold", 220, "rare"),
        ("balsamiq", "Мальопис", "Веселий шрифт із коміксів усюди.",
         "balsamiq", "balsamiq", "balsamiq", "bold", 220, "rare"),
        ("poiret", "Ар-деко", "Тонкі геометричні заголовки двадцятих.",
         "manrope", "poiret", "lora", "airy", 250, "rare"),
        ("russo", "Плакат", "Важкі прямі літери на повен голос.",
         "manrope", "russo", "manrope", "caps", 250, "rare"),
        ("ruslan", "Літопис", "Заголовки, наче з давнього рукопису.",
         "commissioner", "ruslan", "oldstandard", "plain", 300, "rare"),
        ("pixel", "Піксель", "Восьмибітна гра, у якій пишуть вірші.",
         "jetbrains", "pixel", "jetbrains", "plain", 350, "epic"),
    ]  # fmt: skip
    for key, name, description, interface, display, reading, title, price, rarity in fonts:
        value = {"interface": interface, "display": display, "reading": reading, "title": title}
        add(f"font-{key}", name, description, value, price, rarity)

    for key, name, description, colours, price, rarity in [
        ("letters", "Розсипані літери", "Ї, Є, Ґ та інші, розкидані по аркушу.", "7a6a55", 100, "common"),
        ("damask", "Старі шпалери", "Стриманий візерунок вітальні.", "a07c4f", 150, "common"),
        ("hearts", "Сердечка", "Для ніжних текстів.", "e0527f f59ab5", 150, "common"),
        ("embroidery", "Вишиванка", "Червоно-чорний орнамент хрестиком.", "c1121f 2b2b2b", 250, "rare"),
        ("confetti", "Конфеті", "Свято довкола кожного рядка.", "f72585 ffb703 3a86ff 06a77d", 200, "rare"),
    ]:
        value = {"kind": "texture", "pattern": key, "colours": _colours(colours)}
        add(f"bg-{key}", name, description, value, price, rarity)
    for key, name, description, colours, price, rarity in [
        ("candy", "Цукрова вата", "Рожеві й блакитні хмарки.", "ff8fd0 a0c4ff ffd6a5", 250, "common"),
        ("tropic", "Тропічний коктейль", "Манго, лайм і бірюза.", "ffb703 80ed99 00b4d8 ff5d8f", 400, "rare"),
        ("synthwave", "Неонові вогні", "Рожево-синя нічна траса.", "ff2fb9 5b2bff 00d4ff", 500, "epic"),
    ]:  # fmt: skip
        value = {"kind": "mesh", "colours": _colours(colours), "motion": rarity != "common"}
        add(f"bg-{key}", name, description, value, price, rarity)

    for key, name, description, colours, texture, edge, price, rarity in [
        ("rose", "Рожевий листок", "Для листів, які не наважишся надіслати.",
         "ffe3ec 4a1027 f0a9c0", "ruled", "deckle", 120, "common"),
        ("mint", "М'ятний блокнот", "Свіжий зелений аркуш у крапку.",
         "dcf5e6 0f3322 8cc9a6", "dots", "torn", 120, "common"),
        ("sky", "Небесний аркуш", "Блакитна клітинка для легких думок.",
         "dcedff 0f2747 9dc2ea", "grid", "straight", 120, "common"),
        ("lemon", "Лимонний стікер", "Яскрава нотатка, яку не загубиш.",
         "fff176 332c00 d6c02a", "plain", "straight", 120, "common"),
        ("newsprint", "Газетний папір", "Сірувата шорстка сторінка.",
         "e6e3da 1c1b18 b3aea0", "grain", "straight", 120, "common"),
        ("chalkboard", "Шкільна дошка", "Крейда на темно-зеленому.",
         "1f3d30 f1f7ee 3f6352", "ruled", "straight", 220, "rare"),
        ("blueprint", "Синька", "Креслення майбутнього роману.",
         "123a7a eaf2ff 3b67ad", "grid", "straight", 220, "rare"),
    ]:  # fmt: skip
        sheet = dict(zip(("paper", "ink", "line"), _colours(colours), strict=True))
        add(f"paper-{key}", name, description, {**sheet, "texture": texture, "edge": edge}, price, rarity)

    for key, name, pattern, colours, price, rarity in [
        ("binding", "Палітурка", "stripes", "5a1020 3a0a14 d4a94e", 200, "common"),
        ("candy", "Цукерня", "stripes", "ff9ecb ffd6ec ffffff", 200, "common"),
        ("tropic", "Тропіки", "mesh", "00b4d8 80ed99 ffb703", 300, "rare"),
        ("popart", "Попарт", "rays", "ffe14d ff3b30 0b3aa8", 350, "rare"),
    ]:
        value = {"pattern": pattern, "colours": _colours(colours)}
        add(f"cover-{key}", name, "Оформлення обкладинки твого профілю.", value, price, rarity)

    for key, name, style, colours, price, rarity in [
        ("silver", "Срібло", "gold", "d5dbe3 7d8794 ffffff", 500, "rare"),
        ("candy", "Карамель", "double", "ff6ab0 8a5bff", 250, "common"),
        ("rainbow", "Веселка", "holo", "ff3b6b ffc93c 3ac1ff", 800, "epic"),
    ]:
        value = {"style": style, "colours": _colours(colours)}
        add(f"frame-{key}", name, "Рамка довкола твого аватара.", value, price, rarity)

    for key, name, glyph, colours, price in [
        ("wolf", "Вовк", "🐺", "8fa3b8 2f3e50", 200),
        ("sunflower", "Сонях", "🌻", "7cc6ff ffe07a", 200),
        ("mushroom", "Грибочок", "🍄", "ffd9c2 e2574c", 200),
        ("planet", "Планета", "🪐", "3a1c71 d76d77", 250),
        ("whale", "Кит", "🐳", "b8ecff 2f7fd0", 250),
    ]:
        value = {"glyph": glyph, "colours": _colours(colours)}
        add(f"avatar-{key}", name, "Малюнок замість ініціалів.", value, price)

    return rows
