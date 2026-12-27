"""invitations, the creators' mark, and achievements for months completed and friends invited"""

import json
import uuid

import sqlalchemy as sa
from alembic import op

revision = "0060"
down_revision = "0059"
branch_labels = None
depends_on = None

S = "app"
CREATOR = "escapism_creator"
FIRST_POSITION = 800
C, U, R, E, L = "common", "uncommon", "rare", "epic", "legendary"

LADDERS = [
    ("invited", "social", "users", "Запроси друзів, які приживуться в Escapism: {n}.", [
        (1, U, "Привів друга", "Удвох читати веселіше."),
        (3, R, "Душа читацького клубу", "Стільців уже бракує, сідайте на підлогу."),
        (10, E, "Літературний магніт", "Люди приходять на твій голос."),
        (25, L, "Засновник цілого покоління", "Половина стрічки тут завдяки тобі."),
    ]),
    ("full_months", "regularity", "calendar", "Пройди місяців подій: {n}.", [
        (1, U, "Місяць недарма", "Чотири завдання, один вдоволений усміх."),
        (3, R, "Ціла пора року", "Погода мінялася, а ти ні."),
        (6, E, "Пів року пригод", "Календар просить автограф."),
        (12, L, "Повне коло", "Дванадцять місяців, і в кожному твій слід."),
    ]),
]  # fmt: skip


def codes() -> list[str]:
    return [f"{metric}_{goal}" for metric, *_, steps in LADDERS for goal, *_ in steps]


def upgrade() -> None:
    now = sa.func.now()
    op.create_table(
        "invite_codes",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.String(16), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=now, nullable=False),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_invite_codes")),
        sa.UniqueConstraint("code", name=op.f("uq_invite_codes_code")),
        sa.ForeignKeyConstraint(
            ["user_id"], [f"{S}.users.id"], name=op.f("fk_invite_codes_user_id_users"), ondelete="CASCADE"
        ),
        schema=S,
    )
    op.create_table(
        "referrals",
        sa.Column("invitee_id", sa.Uuid(), nullable=False),
        sa.Column("inviter_id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=now, nullable=False),
        sa.Column("settled_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("invitee_id", name=op.f("pk_referrals")),
        sa.CheckConstraint("invitee_id <> inviter_id", name=op.f("ck_referrals_two_people")),
        sa.ForeignKeyConstraint(
            ["invitee_id"], [f"{S}.users.id"], name=op.f("fk_referrals_invitee_id_users"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["inviter_id"], [f"{S}.users.id"], name=op.f("fk_referrals_inviter_id_users"), ondelete="CASCADE"
        ),
        schema=S,
    )
    op.create_index(op.f("ix_referrals_inviter_id"), "referrals", ["inviter_id"], schema=S)

    bind = op.get_bind()
    bind.execute(
        sa.text(
            f"insert into {S}.titles (id, code, name, description, kind, priority) values "
            "(:id, :code, 'Творець Escapism', "
            "'Для тих, хто будував Escapism власними руками. Дається раз і назавжди.', 'honorary', 1000)"
        ),
        {"id": uuid.uuid4(), "code": CREATOR},
    )
    position = FIRST_POSITION
    for metric, category, icon, how, steps in LADDERS:
        for goal, rarity, title, meaning in steps:
            bind.execute(
                sa.text(
                    f"insert into {S}.achievements "
                    "(id, code, title, description, meaning, category, icon, rarity, position, conditions) "
                    "values (:id, :code, :title, :description, :meaning, :category, :icon, :rarity, "
                    ":position, cast(:conditions as jsonb))"
                ),
                {
                    "id": uuid.uuid4(),
                    "code": f"{metric}_{goal}",
                    "title": title,
                    "description": how.format(n=goal),
                    "meaning": meaning,
                    "category": category,
                    "icon": icon,
                    "rarity": rarity,
                    "position": position,
                    "conditions": json.dumps([{"metric": metric, "threshold": goal}]),
                },
            )
            position += 1


def downgrade() -> None:
    listed = sa.bindparam("codes", codes(), expanding=True)
    op.execute(
        sa.text(
            f"delete from {S}.user_achievements where achievement_id in "
            f"(select id from {S}.achievements where code in :codes)"
        ).bindparams(listed)
    )
    op.execute(sa.text(f"delete from {S}.achievements where code in :codes").bindparams(listed))
    op.execute(
        f"delete from {S}.user_titles where title_id in (select id from {S}.titles where code = '{CREATOR}')"
    )
    op.execute(f"delete from {S}.titles where code = '{CREATOR}'")
    op.drop_table("referrals", schema=S)
    op.drop_table("invite_codes", schema=S)
