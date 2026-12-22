import random
from dataclasses import replace

import pytest

from app.core.errors import Conflict
from app.modules.simulator import rules
from app.modules.simulator.rules import ActionId, Direction


def game(**changes: object) -> rules.Game:
    return replace(rules.new_game(Direction.POETRY, random.Random(1)), **changes)  # type: ignore[arg-type]


def test_a_new_game_starts_as_the_old_one_did() -> None:
    start = game()
    assert (start.money, start.inspiration, start.reputation, start.followers) == (2500, 70, 0, 0)
    assert (start.skill, start.charisma, start.hours, start.week) == (10, 10, 20, 1)
    assert start.week_state["topic"] in rules.TOPICS[Direction.POETRY]


def test_offers_stay_within_their_ranges() -> None:
    rng = random.Random(2)
    for action, terms in rules.ACTIONS.items():
        for _ in range(200):
            offer = rules.roll_offer(action, rng)
            assert terms.time[0] <= offer["time"] <= terms.time[1]
            assert terms.inspiration[0] <= offer["inspiration"] <= terms.inspiration[1]
            assert terms.money[0] <= offer["money"] <= terms.money[1]
            assert terms.skill[0] <= offer["skill"] <= terms.skill[1]


def test_work_pays_on_the_terms_shown_and_rolls_new_ones() -> None:
    before = game()
    offer = before.week_state["offers"]["work"]
    after = rules.act(before, ActionId.WORK, random.Random(3))
    assert after.hours == 20 - offer["time"]
    assert after.inspiration == 70 + offer["inspiration"]
    assert after.money == 2500 + offer["money"]
    assert (after.income_total, after.income_literary) == (offer["money"], 0)
    assert after.week_state["counts"] == {"work": 1}
    assert after.week_state["offers"]["work"] != offer
    assert str(offer["money"]) in after.message
    assert before.week_state["counts"] == {}  # the old state is left alone


def test_an_action_is_done_twice_a_week_at_most() -> None:
    rng = random.Random(4)
    state = game()
    for _ in range(2):
        state = rules.act(state, ActionId.READ, rng)
    with pytest.raises(Conflict):
        rules.act(state, ActionId.READ, rng)


@pytest.mark.parametrize("changes", [{"hours": 1}, {"inspiration": 3}])
def test_a_move_the_player_cannot_pay_for_is_refused(changes: dict[str, int]) -> None:
    with pytest.raises(Conflict):
        rules.act(game(**changes), ActionId.WORK, random.Random(5))


def test_rest_cannot_push_inspiration_above_100() -> None:
    assert rules.act(game(inspiration=95), ActionId.REST, random.Random(6)).inspiration == 100


def test_writing_scores_the_state_before_its_cost() -> None:
    before = game()
    offer = before.week_state["offers"]["write"]
    after, work = rules.write(before, "Дощ", "", random.Random(7))
    base = before.skill * 0.5 + before.inspiration * 0.45 + 15
    assert base - 6 <= work.quality <= base + 6
    assert (work.title, work.week) == ("Дощ", 1)
    assert after.skill == before.skill + offer["skill"]
    assert after.inspiration == before.inspiration + offer["inspiration"]
    with pytest.raises(Conflict):
        rules.act(before, ActionId.WRITE, random.Random(7))


def test_quality_rounds_halves_up_and_stays_within_1_and_100() -> None:
    assert rules.quality_of(11, 0, 0) == 21  # 20.5
    assert rules.quality_of(1000, 100, 5) == 100
    assert rules.quality_of(0, 0, -100) == 1


def test_events_go_round_and_one_choice_settles_the_week() -> None:
    assert rules.situation_of(1).title == rules.situation_of(9).title == "Один вільний вечір"
    assert rules.situation_of(8).title == "Тиждень без сил"
    after = rules.resolve_event(game(), 0)
    assert (after.hours, after.money, after.income_total) == (16, 3100, 600)
    with pytest.raises(Conflict):
        rules.resolve_event(after, 1)


def test_an_event_that_costs_money_needs_it_and_adds_no_income() -> None:
    with pytest.raises(Conflict):
        rules.resolve_event(game(week=2, money=299), 0)
    after = rules.resolve_event(game(week=2), 0)
    assert (after.money, after.income_total) == (2200, 0)


@pytest.mark.parametrize("week", [3, 4])
def test_followers_need_a_channel(week: int) -> None:
    with pytest.raises(Conflict, match="канал"):
        rules.resolve_event(game(week=week), 0)
    assert rules.resolve_event(game(week=week, has_channel=True), 0).followers > 0


def test_a_new_week_restores_time_and_offers() -> None:
    rng = random.Random(8)
    tired = rules.resolve_event(rules.act(game(inspiration=40), ActionId.READ, rng), 1)
    after = rules.end_week(tired, rng)
    assert (after.week, after.hours) == (2, 20)
    assert after.inspiration == tired.inspiration + 10
    assert after.week_state["counts"] == {}
    assert not after.week_state["event_done"]
    assert rules.end_week(game(inspiration=96), rng).inspiration == 100


def test_many_weeks_can_be_played() -> None:
    rng = random.Random(9)
    state = game()
    for _ in range(300):
        for action in ActionId:
            if rules.action_block(state, action) is None:
                if action is ActionId.WRITE:
                    state, _work = rules.write(state, "Твір", "", rng)
                else:
                    state = rules.act(state, action, rng)
        for index, choice in enumerate(rules.situation_of(state.week).choices):
            if rules.choice_block(state, choice) is None:
                state = rules.resolve_event(state, index)
                break
        state = rules.end_week(state, rng)
        assert state.money >= 0
        assert 0 <= state.inspiration <= 100
    assert state.week == 301
