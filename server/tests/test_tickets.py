"""Booking references, the QR code's check, "Find my booking", "My tickets" and the profile."""
from app.tickets import ALPHABET, LENGTH, clean_reference, new_reference
from tests.helpers import call, close, guest, make_room, open_window, settle
from tests.test_booking import hold, make_tier, pay, wait_for_expiry, cancel


def booked(client, name="Asha", quantity=2):
    """A guest who has paid for `quantity` places. Returns (headers, the ticket)."""
    _, tier_id = make_tier()
    buyer, _ = guest(client, name)
    ticket = pay(client, hold(client, tier_id, buyer, quantity).json()["id"], buyer)
    assert ticket.status_code == 200, ticket.text
    return buyer, ticket.json()


# ---- references ----

def test_references_are_short_random_and_use_the_safe_alphabet():
    made = {new_reference() for _ in range(2000)}
    assert len(made) == 2000  # no repeats
    assert all(len(r) == LENGTH and set(r) <= set(ALPHABET) for r in made)
    assert not set("01ILO") & set(ALPHABET)  # no look-alike characters


def test_a_typed_reference_is_cleaned():
    assert clean_reference(" ab3de-fgh7k ") == "AB3DEFGH7K"


def test_paying_gives_a_reference_and_the_guest_name(client):
    _, ticket = booked(client, "Asha")
    assert len(ticket["reference"]) == LENGTH and ticket["guest_name"] == "Asha"


def test_paying_twice_gives_the_same_reference(client):
    _, tier_id = make_tier()
    buyer, _ = guest(client)
    hold_id = hold(client, tier_id, buyer).json()["id"]
    assert pay(client, hold_id, buyer).json()["reference"] == pay(client, hold_id, buyer).json()["reference"]


# ---- the QR code's check ----

def test_verify_shows_the_booking_without_a_login(client):
    _, ticket = booked(client, "Asha", quantity=2)

    r = client.get(f"/tickets/verify/{ticket['reference'].lower()}")

    assert r.status_code == 200
    body = r.json()
    assert body["paid"] is True and body["seats"] == ticket["seats"] and body["quantity"] == 2
    assert body["event_name"] == ticket["event_name"] and body["tier_name"] == "Club"


def test_verify_says_nothing_about_people_or_money(client):
    _, ticket = booked(client, "Asha")
    body = client.get(f"/tickets/verify/{ticket['reference']}").json()
    assert set(body) == {"reference", "event_name", "venue", "starts_at", "tier_name", "seats", "quantity", "paid"}
    assert "Asha" not in str(body)


def test_verify_an_unknown_reference_is_not_found(client):
    booked(client)
    assert client.get("/tickets/verify/AAAAAAAAAA").status_code == 404


# ---- Find my booking ----

def test_find_works_from_a_new_device_with_reference_and_name(client):
    _, ticket = booked(client, "Asha")

    r = client.post("/tickets/find", json={"reference": ticket["reference"], "name": "  asha "})

    assert r.status_code == 200
    assert r.json()["id"] == ticket["id"] and r.json()["total_paise"] == ticket["total_paise"]


def test_find_gives_the_same_answer_for_every_wrong_pair(client):
    _, ticket = booked(client, "Asha")
    _, other = booked(client, "Ravi")
    wrong = [
        {"reference": ticket["reference"], "name": "Ravi"},  # real reference, someone else's name
        {"reference": other["reference"], "name": "Asha"},
        {"reference": "AAAAAAAAAA", "name": "Asha"},  # no such reference
    ]
    replies = [client.post("/tickets/find", json=body) for body in wrong]
    assert {(r.status_code, r.text) for r in replies} == {(404, '{"detail":"Not found"}')}


def test_find_uses_the_current_name_after_a_rename(client):
    buyer, ticket = booked(client, "Asha")
    client.patch("/me", json={"name": "Asha K"}, headers=buyer)
    assert client.post("/tickets/find", json={"reference": ticket["reference"], "name": "Asha K"}).status_code == 200
    assert client.post("/tickets/find", json={"reference": ticket["reference"], "name": "Asha"}).status_code == 404


# ---- My tickets ----

def test_my_tickets_lists_paid_held_and_expired_newest_first(client, monkeypatch):
    monkeypatch.setenv("HOLD_SECONDS", "1")
    tiers = [make_tier()[1] for _ in range(4)]
    buyer, _ = guest(client, "Asha")
    gone = hold(client, tiers[0], buyer).json()["id"]
    wait_for_expiry()
    monkeypatch.setenv("HOLD_SECONDS", "300")
    paid = hold(client, tiers[1], buyer).json()["id"]
    pay(client, paid, buyer)
    cancel(client, hold(client, tiers[2], buyer).json()["id"], buyer)  # cancelled: left out
    waiting = hold(client, tiers[3], buyer).json()["id"]

    rows = client.get("/tickets/me", headers=buyer).json()

    assert [(r["hold_id"], r["status"]) for r in rows] == [(waiting, "held"), (paid, "paid"), (gone, "expired")]
    assert rows[1]["ticket"]["reference"] and rows[0]["ticket"] is None


def test_my_tickets_shows_only_your_own(client):
    booked(client, "Asha")
    other, _ = guest(client, "Ravi")
    assert client.get("/tickets/me", headers=other).json() == []
    assert client.get("/tickets/me").status_code == 401


# ---- profile ----

def test_profile_points_are_the_sum_of_your_ledger_rows(client):
    host, _ = guest(client, "Host")
    fan, _ = guest(client, "Fan")
    room_id = make_room(client, host)
    client.post(f"/rooms/{room_id}/join", headers=fan)
    for points in (10, 25):
        window = open_window(client, room_id, host, points=points)
        call(client, window, fan, "yes")
        close(client, window, host)
        settle(client, window, host, "yes")

    assert client.get("/me", headers=fan).json()["points"] == 35
    assert client.get("/me", headers=host).json() == {**client.get("/me", headers=host).json(), "points": 0, "name": "Host"}


def test_rename_changes_your_name_and_is_checked(client):
    me, _ = guest(client, "Asha")
    assert client.patch("/me", json={"name": "  Asha K  "}, headers=me).json()["name"] == "Asha K"
    assert client.get("/me", headers=me).json()["name"] == "Asha K"
    assert client.patch("/me", json={"name": "   "}, headers=me).status_code == 422
    assert client.patch("/me", json={"name": "x" * 21}, headers=me).status_code == 422
    assert client.patch("/me", json={"name": "Nope"}).status_code == 401
