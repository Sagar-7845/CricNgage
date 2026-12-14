"""One person may have only a few unpaid holds at once (MAX_ACTIVE_HOLDS, default 2)."""
from tests.helpers import all_at_once, guest
from tests.test_booking import assert_balanced, available, cancel, hold, make_tier, pay, wait_for_expiry


def test_a_third_active_hold_is_refused(client):
    tiers = [make_tier()[1] for _ in range(3)]
    buyer, _ = guest(client)
    assert hold(client, tiers[0], buyer, key="a").status_code == 201
    assert hold(client, tiers[1], buyer).status_code == 201

    third = hold(client, tiers[2], buyer)

    assert third.status_code == 409 and "already have 2 holds" in third.json()["detail"]
    assert available(tiers[2]) == 10  # nothing was taken
    assert hold(client, tiers[0], buyer, key="a").status_code == 201  # a retry is still answered
    assert hold(client, tiers[2], guest(client)[0]).status_code == 201  # the limit is per person


def test_paying_or_cancelling_frees_a_place_in_the_limit(client):
    _, tier_id = make_tier()
    buyer, _ = guest(client)
    first = hold(client, tier_id, buyer).json()["id"]
    second = hold(client, tier_id, buyer).json()["id"]

    pay(client, first, buyer)
    third = hold(client, tier_id, buyer)
    assert third.status_code == 201
    assert hold(client, tier_id, buyer).status_code == 409

    cancel(client, second, buyer)
    assert hold(client, tier_id, buyer).status_code == 201
    assert_balanced()


def test_an_expired_hold_does_not_count(client, monkeypatch):
    monkeypatch.setenv("HOLD_SECONDS", "1")
    tiers = [make_tier()[1] for _ in range(3)]
    buyer, _ = guest(client)
    hold(client, tiers[0], buyer)
    hold(client, tiers[1], buyer)
    wait_for_expiry()

    assert hold(client, tiers[2], buyer).status_code == 201


def test_the_limit_holds_when_one_person_tries_many_tiers_at_once(client):
    for _ in range(3):  # a race, so try it a few times
        tiers = [make_tier()[1] for _ in range(10)]
        buyer, _ = guest(client)

        replies = all_at_once(client, 10, lambda n: hold(client, tiers[n], buyer))

        assert sorted(r.status_code for r in replies) == [201] * 2 + [409] * 8
    assert_balanced()


def test_the_limit_can_be_changed(client, monkeypatch):
    monkeypatch.setenv("MAX_ACTIVE_HOLDS", "1")
    _, tier_id = make_tier()
    buyer, _ = guest(client)

    assert hold(client, tier_id, buyer).status_code == 201
    assert hold(client, tier_id, buyer).status_code == 409
