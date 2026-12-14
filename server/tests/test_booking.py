"""Match experience booking: no overselling, safe retries, expiry, payment and seat numbers."""
import random
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db import get_engine
from app.models import Booking, BookingSeat, Event, Hold, Tier
from seed import seed
from tests.helpers import all_at_once, guest


# ---- helpers ----

def make_tier(capacity=10, price=100_000, most=10):
    """One event with one tier, written straight to the database. Returns (event id, tier id)."""
    with Session(get_engine()) as session:
        event = Event(name=f"Test match {uuid.uuid4()}", venue="Harbour Stadium",
                      starts_at=datetime(2027, 4, 3, tzinfo=timezone.utc))
        session.add(event)
        session.flush()
        tier = Tier(event_id=event.id, name="Club", capacity=capacity, available=capacity, next_seat=1,
                    price_per_person=price, max_per_booking=most)
        session.add(tier)
        session.commit()
        return str(event.id), str(tier.id)


def hold(client, tier_id, who, quantity=1, key=None):
    headers = {**who, "Idempotency-Key": key or str(uuid.uuid4())}
    return client.post(f"/tiers/{tier_id}/holds", json={"quantity": quantity}, headers=headers)


def pay(client, hold_id, who):
    return client.post(f"/holds/{hold_id}/pay", headers=who)


def cancel(client, hold_id, who):
    return client.delete(f"/holds/{hold_id}", headers=who)


def available(tier_id):
    """Read straight from the database, so the read itself releases nothing."""
    with Session(get_engine()) as session:
        return session.get(Tier, uuid.UUID(tier_id)).available


def count(model):
    with Session(get_engine()) as session:
        return session.scalar(select(func.count()).select_from(model))


# one statement, so the three numbers come from the same instant
BALANCE = text("""
    select t.capacity, t.available,
           coalesce((select sum(quantity) from holds where tier_id = t.id and status = 'active'), 0) as held,
           coalesce((select sum(quantity) from bookings where tier_id = t.id), 0) as sold,
           (select count(*) from booking_seats where tier_id = t.id) as seats
    from tiers t
""")


def assert_balanced():
    """capacity = available + active holds + sold, for every tier."""
    with get_engine().connect() as connection:
        rows = connection.execute(BALANCE).all()
    for row in rows:
        assert row.available >= 0, row
        assert row.capacity == row.available + row.held + row.sold, row
        assert row.seats == row.sold, row
    return rows


def wait_for_expiry():
    """Wait until every active hold is past its time by the DATABASE's clock, which is the clock
    that decides. A fixed sleep is not enough: a database in Docker can drift from this computer."""
    deadline = time.time() + 15
    still_running = text("select count(*) from holds where status = 'active' and expires_at > clock_timestamp()")
    while True:
        with get_engine().connect() as connection:
            if connection.execute(still_running).scalar_one() == 0:
                return
        assert time.time() < deadline, "the holds did not expire"
        time.sleep(0.1)


# ---- no overselling ----

def test_20_parallel_holds_of_2_on_5_places(client):
    _, tier_id = make_tier(capacity=5)
    buyers = [guest(client)[0] for _ in range(20)]

    replies = all_at_once(client, 20, lambda n: hold(client, tier_id, buyers[n], quantity=2))

    codes = sorted(r.status_code for r in replies)
    assert codes == [201] * 2 + [409] * 18
    assert available(tier_id) == 1
    assert_balanced()
    print(f"\n20 parallel holds of 2 on 5 places: {codes.count(201)} succeeded, {codes.count(409)} conflicts, "
          f"{available(tier_id)} left")


def test_available_never_goes_below_zero(client):
    _, tier_id = make_tier(capacity=7)
    buyers = [guest(client)[0] for _ in range(60)]

    replies = all_at_once(client, 60, lambda n: hold(client, tier_id, buyers[n], quantity=1 + n % 3))

    assert {r.status_code for r in replies} <= {201, 409}
    assert available(tier_id) >= 0
    assert_balanced()
    # and the database itself refuses a negative count, whatever the code does
    with pytest.raises(IntegrityError), get_engine().begin() as connection:
        connection.execute(text("update tiers set available = -1"))


def test_max_places_per_booking(client):
    _, tier_id = make_tier(capacity=50, most=4)
    buyer, _ = guest(client)

    assert hold(client, tier_id, buyer, quantity=5).status_code == 422
    assert hold(client, tier_id, buyer, quantity=0).status_code == 422
    assert hold(client, tier_id, buyer, quantity=4).status_code == 201
    assert available(tier_id) == 46


# ---- safe retries ----

def test_100_parallel_holds_with_the_same_key_create_one_hold(client):
    _, tier_id = make_tier(capacity=10)
    buyer, _ = guest(client)

    replies = all_at_once(client, 100, lambda _: hold(client, tier_id, buyer, quantity=2, key="same"))

    assert [r.status_code for r in replies] == [201] * 100
    assert len({r.text for r in replies}) == 1
    assert count(Hold) == 1 and available(tier_id) == 8
    print(f"\n100 parallel holds, one key: {count(Hold)} hold, {available(tier_id)} of 10 places left")


def test_a_retry_still_works_when_the_tier_is_now_full(client):
    _, tier_id = make_tier(capacity=2)
    buyer, _ = guest(client)
    first = hold(client, tier_id, buyer, quantity=2, key="a")

    assert hold(client, tier_id, buyer, quantity=2, key="a").json() == first.json()
    assert hold(client, tier_id, buyer, quantity=1, key="a").status_code == 409  # same key, new request


def test_one_key_sent_to_two_tiers_at_once_makes_one_hold(client):
    for _ in range(5):  # a race, so try it a few times
        _, first = make_tier(capacity=5)
        _, second = make_tier(capacity=5)
        buyer, _ = guest(client)
        key = str(uuid.uuid4())

        replies = all_at_once(client, 20, lambda n: hold(client, [first, second][n % 2], buyer, key=key))

        assert {r.status_code for r in replies} == {201, 409}
        assert available(first) + available(second) == 9  # one place taken, not two
    assert_balanced()


# ---- expiry ----

def test_an_expired_hold_returns_its_count_when_read(client, monkeypatch):
    monkeypatch.setenv("HOLD_SECONDS", "2")
    event_id, tier_id = make_tier(capacity=5)
    buyer, _ = guest(client)
    assert hold(client, tier_id, buyer, quantity=3).status_code == 201
    wait_for_expiry()
    assert available(tier_id) == 2  # nothing has released it yet

    tiers = client.get(f"/events/{event_id}/tiers", headers=buyer).json()

    assert tiers[0]["available"] == 5
    assert_balanced()


def test_an_expired_hold_returns_its_count_through_the_background_sweep(client, monkeypatch):
    monkeypatch.setenv("HOLD_SECONDS", "2")
    monkeypatch.setenv("SWEEP_SECONDS", "1")
    _, tier_id = make_tier(capacity=5)
    buyer, _ = guest(client)
    hold(client, tier_id, buyer, quantity=3)

    deadline = time.time() + 8
    while available(tier_id) != 5:  # no API call here: only the sweep can free the places
        assert time.time() < deadline, "the sweep did not release the hold"
        time.sleep(0.2)
    assert_balanced()


def test_paying_after_expiry_is_refused(client, monkeypatch):
    monkeypatch.setenv("HOLD_SECONDS", "2")
    _, tier_id = make_tier(capacity=5)
    buyer, _ = guest(client)
    hold_id = hold(client, tier_id, buyer, quantity=2).json()["id"]
    wait_for_expiry()

    assert pay(client, hold_id, buyer).status_code == 410
    assert pay(client, hold_id, buyer).status_code == 410
    assert count(Booking) == 0 and available(tier_id) == 5
    assert_balanced()


# ---- cancel ----

def test_cancelling_returns_the_count_once(client):
    _, tier_id = make_tier(capacity=5)
    buyer, _ = guest(client)
    hold_id = hold(client, tier_id, buyer, quantity=3).json()["id"]

    first, second = cancel(client, hold_id, buyer), cancel(client, hold_id, buyer)

    assert first.json()["status"] == second.json()["status"] == "cancelled"
    assert available(tier_id) == 5
    assert pay(client, hold_id, buyer).status_code == 409
    assert_balanced()


def test_a_paid_hold_cannot_be_cancelled(client):
    _, tier_id = make_tier(capacity=5)
    buyer, _ = guest(client)
    hold_id = hold(client, tier_id, buyer).json()["id"]
    pay(client, hold_id, buyer)

    assert cancel(client, hold_id, buyer).status_code == 409
    assert available(tier_id) == 4
    assert_balanced()


# ---- payment, money and seats ----

def test_paying_twice_gives_one_booking(client):
    _, tier_id = make_tier(capacity=10)
    buyer, _ = guest(client)
    hold_id = hold(client, tier_id, buyer, quantity=2).json()["id"]

    together = all_at_once(client, 20, lambda _: pay(client, hold_id, buyer))
    later = pay(client, hold_id, buyer)

    assert [r.status_code for r in together] == [200] * 20
    assert len({r.text for r in together} | {later.text}) == 1
    assert "MOCK" in later.json()["payment"]
    assert count(Booking) == 1 and count(BookingSeat) == 2
    assert client.get("/bookings/me", headers=buyer).json() == [later.json()]
    assert_balanced()


def test_parallel_payments_never_give_the_same_seat_twice(client):
    _, tier_id = make_tier(capacity=90)
    buyers = [guest(client)[0] for _ in range(30)]
    holds = [hold(client, tier_id, buyer, quantity=3).json()["id"] for buyer in buyers]

    replies = all_at_once(client, 30, lambda n: pay(client, holds[n], buyers[n]))

    assert [r.status_code for r in replies] == [200] * 30
    groups = [r.json()["seats"] for r in replies]
    assert sorted(seat for group in groups for seat in group) == list(range(1, 91))  # 1..90, no repeats
    assert all(group == list(range(group[0], group[0] + 3)) for group in groups)  # each group together
    assert_balanced()
    print(f"\n30 parallel payments of 3: seats 1 to 90, each given once, every group side by side")


@pytest.mark.parametrize("price, quantity, base, fee", [
    (4_137_674, 6, 24_826_044, 2_482_604),  # the example: 2482604.4 paise, the fraction is dropped
    (999, 1, 999, 99),
    (150_000, 4, 600_000, 60_000),
])
def test_the_fee_is_exactly_ten_percent_in_paise(client, price, quantity, base, fee):
    _, tier_id = make_tier(capacity=10, price=price)
    buyer, _ = guest(client)
    hold_id = hold(client, tier_id, buyer, quantity=quantity).json()["id"]

    booking = pay(client, hold_id, buyer).json()

    assert (booking["base_paise"], booking["fee_paise"], booking["total_paise"]) == (base, fee, base + fee)
    print(f"\nbase {base} paise -> fee {booking['fee_paise']}, total {booking['total_paise']}")


# ---- the invariant, under a mix of everything ----

def test_capacity_always_equals_available_plus_held_plus_sold(client, monkeypatch):
    monkeypatch.setenv("HOLD_SECONDS", "2")  # so that some holds expire in the middle
    monkeypatch.setenv("SWEEP_SECONDS", "1")
    tiers = [make_tier(capacity=30, most=4)[1] for _ in range(2)]
    buyers = [guest(client)[0] for _ in range(20)]

    def shopper(number):
        dice = random.Random(number)  # seeded, so a failure can be repeated
        buyer = buyers[number]
        for _ in range(8):
            reply = hold(client, dice.choice(tiers), buyer, quantity=dice.randint(1, 4))
            assert reply.status_code in (201, 409), reply.text
            if reply.status_code == 201:
                choice = dice.choice(["pay", "cancel", "leave", "wait then pay"])
                if choice == "wait then pay":
                    time.sleep(2.1)
                if choice == "cancel":
                    assert cancel(client, reply.json()["id"], buyer).status_code == 200
                elif choice != "leave":
                    assert pay(client, reply.json()["id"], buyer).status_code in (200, 410)

    checks = 0
    with ThreadPoolExecutor(max_workers=20) as pool:
        shoppers = [pool.submit(shopper, n) for n in range(20)]
        while not all(s.done() for s in shoppers):
            assert_balanced()  # true at every moment, not only at the end
            checks += 1
            time.sleep(0.05)
        for s in shoppers:
            s.result()  # re-raise any failure from a thread

    for row in assert_balanced():
        print(f"\ncapacity {row.capacity} = available {row.available} + held {row.held} + sold {row.sold}")
    print(f"checked {checks} times while 20 shoppers were busy")


# ---- access and seed data ----

def test_login_is_needed_and_holds_are_private(client):
    _, tier_id = make_tier()
    owner, _ = guest(client)
    stranger, _ = guest(client)
    hold_id = hold(client, tier_id, owner).json()["id"]

    assert client.get("/events").status_code == 401
    assert hold(client, tier_id, {}).status_code == 401
    assert pay(client, hold_id, stranger).status_code == 403
    assert cancel(client, hold_id, stranger).status_code == 403
    assert client.get("/bookings/me", headers=stranger).json() == []


def test_the_seed_script_makes_3_events_with_3_tiers_each(client):
    with Session(get_engine()) as session:
        assert seed(session) == 3
        assert seed(session) == 0  # running it again adds nothing
    buyer, _ = guest(client)

    events = client.get("/events", headers=buyer).json()

    assert len(events) == 3
    assert events[0]["name"] == "Mumbai Mariners vs Delhi Dragons"
    for event in events:
        tiers = client.get(f"/events/{event['id']}/tiers", headers=buyer).json()
        assert [t["name"] for t in tiers] == ["Lounge", "Club", "General"]
