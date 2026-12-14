"""Test works for a developer's own computer, so the feed and catalogue have something to show.

Adds a few public test authors (passwords are public, like the other test accounts) and published
works by them. Works have fixed slugs, so running it again changes nothing that is already there.
Refuses to run anywhere but a local development or test site.
"""

from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import security
from app.core.config import Settings
from app.core.text import count_words, excerpt
from app.modules.publications.models import Tag, Work, WorkFormat, WorkStatus
from app.modules.users import service
from app.modules.users.models import Role
from app.modules.users.seed import require_local

PASSWORD = "local-only-Writer-5ks1-rukopys"

AUTHORS = [
    ("olena.kuzmenko@example.com", "test-olena-kuzmenko", "Олена Кузьменко"),
    ("dmytro.ko@example.com", "test-dmytro-ko", "dmytro_ko"),
    ("mariia.savka@example.com", "test-mariia-savka", "Марія Савка"),
    ("ivan.petruk@example.com", "test-ivan-petruk", "Іван Петрук"),
    ("oksana.lys@example.com", "test-oksana-lys", "Оксана Лис"),
    ("taras.bilenko@example.com", "test-taras-bilenko", "Тарас Біленко"),
]

# (slug, author index, category, format, title, summary, tags, body)
WORKS = [
    (
        "seed-mizh-riadkamy-tyshi",
        2,
        "poetry",
        WorkFormat.POST,
        "Між рядками тиші",
        "Поезія про те, що залишається між нами.",
        ["тиша", "лірика"],
        "Між рядками тиші\nживе те, що ми не сказали.\nВоно не зникає —\nлише чекає, доки хтось\nпрочитає його вголос.\n\nЯ складаю ці слова\nяк листи без адреси,\nі все одно вірю,\nщо вони дійдуть.",
    ),
    (
        "seed-literatura-yak-vtecha",
        1,
        "essay",
        WorkFormat.POST,
        "Література як втеча і повернення",
        "Есей про те, чому ми тікаємо в книжки — і що приносимо назад.",
        ["есей", "читання"],
        "Ми часто кажемо, що читаємо, аби втекти. Але кожна втеча має дорогу назад.\n\nКнижка — це не двері, що зачиняються за спиною. Це вікно, крізь яке ми бачимо власну кімнату під іншим кутом. Повертаючись, ми приносимо з собою трохи світла з чужих світів — і вже не можемо дивитися на своє так, як раніше.",
    ),
    (
        "seed-inodi-odna-storinka",
        0,
        "prose",
        WorkFormat.POST,
        "Іноді одна сторінка змінює цілий день",
        "Коротке оповідання про ранок, який пішов не за планом.",
        ["оповідання", "місто"],
        "Вона відкрила книжку в метро лише для того, щоб не дивитися на годинник. На третій станції зрозуміла, що проїхала свою. На п’ятій — що їй байдуже.\n\nТого дня вона вперше за рік вийшла на поверхню в незнайомому районі, купила каву в кіоску без назви й дочитала розділ на лавці під каштаном. На роботу запізнилася на годину. Нікому не пояснювала чому.",
    ),
    (
        "seed-vechir-u-lvovi",
        3,
        "prose",
        WorkFormat.POST,
        "Вечір у Львові",
        "Дощ, бруківка і зустріч, якої не мало статися.",
        ["місто", "кохання"],
        "Дощ почався саме тоді, коли я забув парасолю. Під аркою на Вірменській уже стояла дівчина з книжкою, захищаючи її долонею від крапель.\n\n— Детектив? — спитав я.\n— Поезія, — відповіла вона. — Але з таким сюжетом, що детективи заздрять.\n\nДощ ішов ще сорок хвилин. Ми встигли прочитати пів збірки.",
    ),
    (
        "seed-suchasna-proza",
        4,
        "criticism",
        WorkFormat.POST,
        "Сучасна українська проза: що читати взимку",
        "Добірка книжок для довгих вечорів.",
        ["добірка", "рецензія"],
        "Зима — найкращий час для повільних романів. Ось кілька думок про те, як обирати книжку, з якою хочеться провести не один вечір.\n\nШукайте тексти, де атмосфера важить більше за сюжет. Де можна зупинитися на абзаці й перечитати його двічі — не тому що незрозуміло, а тому що гарно.",
    ),
    (
        "seed-lysty-do-moria",
        0,
        "poetry",
        WorkFormat.POST,
        "Листи до моря",
        "Цикл коротких віршів про відстань.",
        ["море", "лірика"],
        "Пишу тобі, море,\nз міста, де немає горизонту.\nТут небо тримається на дахах,\nа хвилі — лише в трамвайних дзвониках.\n\nЧекай мене влітку.\nЯ привезу тобі всі слова,\nякі не вмістилися в листи.",
    ),
    (
        "seed-tin-na-pidvikonni",
        5,
        "prose",
        WorkFormat.POST,
        "Тінь на підвіконні",
        "Містичне оповідання про стару квартиру.",
        ["містика", "горор"],
        "Щовечора о дев’ятій на підвіконні з’являлася тінь вази. Вази в квартирі не було.\n\nЯ переставляв лампу, зашторював вікна, вимикав світло. Тінь лишалася. Аж поки одного вечора поруч із нею не з’явилася тінь руки, що ставила в неї квіти.",
    ),
    (
        "seed-chai-z-babusynoiu-bliashankoiu",
        2,
        "prose",
        WorkFormat.POST,
        "Бляшанка з-під печива",
        "Теплий спогад про бабусині листи.",
        ["родина", "спогади"],
        "Бабуся складала листи в бляшанку з-під печива. Казала, що слова теж треба тримати там, де пахне ваніллю, — тоді вони не черствіють.\n\nКоли я нарешті відкрила її, листів було сорок два. Жоден не був надісланий. Усі були адресовані мені.",
    ),
    (
        "seed-drakon-menshyi-za-slavu",
        5,
        "fanfiction",
        WorkFormat.BOOK,
        "Менший за славу",
        "Фентезійна пригода про лицаря, який боявся більше за дракона.",
        ["фентезі", "пригоди"],
        "Карта брехала, компас мовчав, а дракон виявився меншим, ніж його слава. Головне — не показати йому, що я теж.\n\n— Ти прийшов мене вбити? — спитав дракон, позіхаючи.\n— Я прийшов… поговорити, — відповів я, бо меч раптом здався надто важким.",
    ),
    (
        "seed-bez-sufliera",
        4,
        "drama",
        WorkFormat.POST,
        "Без суфлера",
        "Одноактна п’єса про першу виставу.",
        ["театр", "сміливість"],
        "СЦЕНА. Порожня сцена, один стілець.\n\nВОНА (виходить, зупиняється): Я забула текст.\n(Пауза.)\nВОНА: Тоді скажу те, що думаю насправді.\n\nЗАВІСА не опускається.",
    ),
    (
        "seed-nichnyi-na-vorokhtu",
        1,
        "prose",
        WorkFormat.POST,
        "Нічний на Ворохту",
        "Дорожня історія про двох незнайомців і одні навушники.",
        ["кохання", "подорожі"],
        "Ми ділили навушники в нічному потязі, і кожна станція звучала як приспів, який хочеться почути ще раз.\n\nВона вийшла в Яремчі. Я — у Ворохті. Плейлист досі називається її іменем.",
    ),
    (
        "seed-pro-pereklad-tyshi",
        3,
        "translation",
        WorkFormat.POST,
        "Як перекласти тишу",
        "Нотатки перекладача про паузи в тексті.",
        ["переклад", "есей"],
        "Найважче в перекладі — не слова, а паузи між ними. В одній мові мовчання означає згоду, в іншій — образу.\n\nЯ вчуся перекладати не речення, а подих автора.",
    ),
    (
        "seed-knyzhkovyi-shchodennyk-hruden",
        4,
        "literary-blog",
        WorkFormat.POST,
        "Книжковий щоденник: грудень",
        "Що я прочитала цього місяця і що раджу.",
        ["блог", "добірка"],
        "Грудень вийшов повільним і затишним. Три романи, дві збірки віршів і одна книжка, яку я так і не дочитала — і це теж нормально.\n\nДілюся враженнями й чекаю ваших порад у коментарях.",
    ),
    (
        "seed-adresa",
        0,
        "poetry",
        WorkFormat.POST,
        "Адреса",
        "Короткий вірш про «до завтра».",
        ["кохання", "лірика"],
        "Ти сказав «до завтра»\nтак, ніби завтра — це місце,\nі ми обоє знаємо адресу.\n\nЯ прийшла раніше.\nТебе ще не було.\nАле двері вже були відчинені.",
    ),
    (
        "seed-peredpokii",
        2,
        "prose",
        WorkFormat.POST,
        "Передпокій",
        "Мініатюра про втрату й очікування.",
        ["втрата", "мініатюра"],
        "Його пальто досі висить у передпокої. Я не прибираю: хай хоч щось у цьому домі чекає так само вперто, як я.",
    ),
    (
        "seed-pershyi-rozdil-mista",
        1,
        "prose",
        WorkFormat.BOOK,
        "Місто, якого немає на мапі",
        "Початок роману про протилежний берег.",
        ["містика", "місто"],
        "На мапі місто закінчувалося річкою. Але того ранку за річкою з’явилися дахи, і з одного з них хтось махав мені моїм же шарфом.\n\nЯ пішов до мосту. Міст був на місці. Його просто ніхто раніше не помічав.",
    ),
]


async def _tag(session: AsyncSession, name: str) -> Tag:
    tag = await session.scalar(select(Tag).where(Tag.name == name))
    if tag is None:
        tag = Tag(name=name)
        session.add(tag)
        await session.flush()
    return tag


async def seed(session: AsyncSession, settings: Settings) -> tuple[int, int]:
    """Returns (authors created, works created)."""
    require_local(settings)
    users = []
    new_authors = 0
    for email, slug, alias in AUTHORS:
        user = await service.by_email(session, email)
        if user is None:
            password_hash = await security.hash_password(PASSWORD)
            user = await service.create(session, email, alias, password_hash=password_hash, verified=True)
            new_authors += 1
        await service.provision(session, user, slug, {Role.READER, Role.AUTHOR}, public=True)
        users.append(user)

    now = datetime.now(UTC)
    new_works = 0
    for at, (slug, author, category, format, title, summary, tags, body) in enumerate(WORKS):
        if await session.scalar(select(Work.id).where(Work.slug == slug)) is not None:
            continue
        work = Work(
            author_id=users[author].id,
            category_id=category,
            format=format.value,
            status=WorkStatus.PUBLISHED,
            slug=slug,
            title=title,
            summary=summary,
            body=body,
            excerpt=excerpt(body),
            word_count=count_words(body),
            published_at=now - timedelta(hours=2 + at * 7),
        )
        work.tags = [await _tag(session, name) for name in tags]
        session.add(work)
        new_works += 1
    await session.commit()
    return new_authors, new_works
