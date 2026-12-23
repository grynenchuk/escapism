"""genres as rubrics of the second level; the response an author wants and the edition of a book"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0052"
down_revision = "0051"
branch_labels = None
depends_on = None

S = "app"

# The genres of the old site. Its "other" is not here: a work without a genre stays in the rubric itself.
# A label stands alone on a card, so it says what it is without the rubric beside it.
GENRES = {
    "poetry": [
        ("lyrical", "Лірика"),
        ("philosophical", "Філософська лірика"),
        ("civic", "Громадянська лірика"),
        ("war", "Воєнна поезія"),
        ("nature", "Поезія про природу"),
        ("love", "Поезія про кохання"),
        ("urban", "Міська поезія"),
        ("humor", "Гумористична поезія"),
        ("haiku", "Хоку"),
        ("free-verse", "Вільний вірш"),
    ],
    "prose": [
        ("fantasy", "Фентезі"),
        ("science-fiction", "Наукова фантастика"),
        ("detective", "Детектив"),
        ("romance", "Романтика"),
        ("contemporary", "Сучасна проза"),
        ("historical", "Історична проза"),
        ("adventure", "Пригодницька проза"),
        ("horror", "Горор"),
        ("psychological", "Психологічна проза"),
    ],
    "essay": [
        ("personal", "Особисте есе"),
        ("cultural", "Есе про культуру"),
        ("documentary", "Документальне есе"),
        ("philosophical", "Філософське есе"),
    ],
    "criticism": [
        ("review", "Рецензія"),
        ("analysis", "Аналіз твору"),
        ("literary-process", "Літературний процес"),
    ],
    "fanfiction": [
        ("books", "Фанфік за книжками"),
        ("film-tv", "Фанфік за кіно й серіалами"),
        ("games", "Фанфік за іграми"),
        ("anime", "Фанфік за аніме"),
    ],
    "literary-blog": [
        ("book-blog", "Книжкові враження"),
        ("reviews", "Огляди й добірки"),
        ("author-diary", "Щоденник автора"),
        ("industry", "Новини й події"),
    ],
    "drama": [("drama", "Драма"), ("comedy", "Комедія"), ("tragedy", "Трагедія")],
    "translation": [
        ("poetry", "Переклад поезії"),
        ("prose", "Переклад прози"),
        ("classic", "Переклад класики"),
    ],
    "general": [
        ("reflection", "Роздуми"),
        ("question", "Запитання"),
        ("announcement", "Оголошення"),
        ("proposal", "Пропозиція"),
        ("personal-note", "Особистий запис"),
    ],
}


def upgrade() -> None:
    op.add_column(
        "works", sa.Column("feedback_wanted", sa.String(12), server_default="", nullable=False), schema=S
    )
    op.create_check_constraint(
        op.f("ck_works_feedback_wanted"),
        "works",
        "feedback_wanted in ('', 'critique', 'support', 'ideas', 'inspiration')",
        schema=S,
    )
    op.add_column(
        "works",
        sa.Column("edition", postgresql.JSONB(), server_default=sa.text("'{}'"), nullable=False),
        schema=S,
    )
    # A rubric the administration removed or already named so is left as it is.
    insert = sa.text(
        "insert into app.categories (id, parent_id, slug, label, position) "
        "select :id, :parent, :id, :label, :position "
        "where exists (select 1 from app.categories where id = :parent) on conflict do nothing"
    )
    for parent, genres in GENRES.items():
        for position, (name, label) in enumerate(genres):
            op.execute(
                insert.bindparams(id=f"{parent}-{name}", parent=parent, label=label, position=position)
            )


def downgrade() -> None:
    for parent, genres in GENRES.items():
        for name, _ in genres:
            genre = f"{parent}-{name}"
            op.execute(
                sa.text("update app.works set category_id = :parent where category_id = :id").bindparams(
                    parent=parent, id=genre
                )
            )
            op.execute(sa.text("delete from app.categories where id = :id").bindparams(id=genre))
    op.drop_column("works", "edition", schema=S)
    op.drop_constraint(op.f("ck_works_feedback_wanted"), "works", schema=S, type_="check")
    op.drop_column("works", "feedback_wanted", schema=S)
