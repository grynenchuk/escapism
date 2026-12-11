"""Initial directions and genres, copied from the legacy `dist/literary-taxonomy.js`. Ids are unchanged so
imported works keep their classification. After the first migration the database is the source of truth."""

_RAW: dict[str, tuple[str, list[str]]] = {
    "poetry": ("Поезія", ["lyrical:Лірична", "philosophical:Філософська", "civic:Громадянська", "war:Воєнна", "nature:Про природу", "love:Про кохання", "urban:Міська", "humor:Гумористична", "haiku:Хоку", "free_verse:Вільний вірш", "other:Інша"]),
    "prose": ("Проза", ["fantasy:Фентезі", "science_fiction:Наукова фантастика", "detective:Детектив", "romance:Романтика", "contemporary:Сучасна", "historical:Історична", "adventure:Пригодницька", "horror:Горор", "psychological:Психологічна", "other:Інша"]),
    "essay": ("Есеїстика", ["personal:Особисте есе", "cultural:Про культуру", "documentary:Документальна", "philosophical:Філософська", "other:Інша"]),
    "criticism": ("Літературна критика", ["review:Рецензія", "analysis:Аналіз твору", "literary_process:Літературний процес", "other:Інша"]),
    "fanfiction": ("Фанфіки", ["books:За мотивами книжок", "film_tv:За мотивами кіно й серіалів", "games:За мотивами ігор", "anime:За мотивами аніме", "other:Інші"]),
    "literary_blog": ("Книжковий або літературний блог", ["book_blog:Книжкові враження", "reviews:Огляди й добірки", "author_diary:Щоденник автора", "industry:Новини й події", "other:Інше"]),
    "drama": ("Драматургія", ["drama:Драма", "comedy:Комедія", "tragedy:Трагедія", "other:Інше"]),
    "translation": ("Переклад", ["poetry:Поезія", "prose:Проза", "classic:Класика", "other:Інше"]),
    "general": ("Інше й особисті дописи", ["reflection:Роздуми", "question:Запитання", "announcement:Оголошення", "proposal:Пропозиція", "personal_note:Особистий запис", "other:Інше"]),
}  # fmt: skip  # noqa: E501

DIRECTIONS: list[tuple[str, str]] = [(key, label) for key, (label, _) in _RAW.items()]
GENRES: list[tuple[str, str, str]] = [
    (direction, *entry.split(":", 1))  # type: ignore[misc]
    for direction, (_, entries) in _RAW.items()
    for entry in entries
]
