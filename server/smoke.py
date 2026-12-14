"""A quick end-to-end check of a running server, local or hosted.

    python smoke.py http://127.0.0.1:8000
    python smoke.py https://your-server.onrender.com

It needs only Python (no packages). It creates real data on that server: two guests, one room,
one question and one MOCK booking of the cheapest place, then checks that booking's reference.
Last, it saves the fan as an account (a random smoke_ username and password, never printed) and
signs in to it again with no token, checking the same user, ticket and points come back.
Each run adds 2 failed sign-ins to the counters of this computer's address (the limit is 20)."""
import json
import secrets
import sys
import time
import urllib.error
import urllib.request
import uuid

WAKE_SECONDS = 90  # a free server that was asleep can take about a minute to answer


class Failed(Exception):
    pass


def request(root, method, path, token=None, body=None, key=None, expect=(200, 201), timeout=60):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if key:
        headers["Idempotency-Key"] = key
    data = None if body is None else json.dumps(body).encode()
    call = urllib.request.Request(f"{root}/api/v1{path}", data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(call, timeout=timeout) as reply:
            status, text = reply.status, reply.read()
    except urllib.error.HTTPError as error:
        status, text = error.code, error.read()
    except (urllib.error.URLError, OSError) as error:
        raise Failed(f"could not reach the server ({type(error).__name__})")
    if status not in expect:
        raise Failed(f"{method} {path} answered {status}: {text[:150].decode(errors='replace')}")
    return json.loads(text)


def wake(root):
    deadline = time.time() + WAKE_SECONDS
    while True:
        try:
            return request(root, "GET", "/ping", timeout=15)
        except Failed:
            if time.time() > deadline:
                raise
            print("      waiting for the server to wake up ...")
            time.sleep(3)


def main(root: str) -> int:
    root = root.rstrip("/")
    state = {}

    def guest_login():
        wake(root)
        state["host"] = request(root, "POST", "/auth/guest", body={"name": "Smoke host"})["token"]
        state["fan"] = request(root, "POST", "/auth/guest", body={"name": "Smoke fan"})["token"]
        return "two guests logged in"

    def list_events():
        events = request(root, "GET", "/events", state["fan"])
        if not events:
            raise Failed("there are no events: run seed.py against this database")
        state["events"] = events
        return f"{len(events)} events"

    def hold():
        for event in state["events"]:
            tiers = request(root, "GET", f"/events/{event['id']}/tiers", state["fan"])
            free = [t for t in tiers if t["available"] > 0]
            if free:
                tier = min(free, key=lambda t: t["price_per_person"])
                made = request(root, "POST", f"/tiers/{tier['id']}/holds", state["fan"],
                               body={"quantity": 1}, key=str(uuid.uuid4()))
                state["hold"] = made["id"]
                return f"1 place held in {tier['name']}"
        raise Failed("every tier is sold out")

    def pay():
        state["booking"] = request(root, "POST", f"/holds/{state['hold']}/pay", state["fan"])
        return f"MOCK payment of {state['booking']['total_paise']} paise"

    def ticket():
        mine = request(root, "GET", "/bookings/me", state["fan"])
        if state["booking"] not in mine:
            raise Failed("the booking is not in my tickets")
        return f"seat {state['booking']['seats'][0]}, {state['booking']['tier_name']}"

    def verify():
        reference = state["booking"].get("reference")
        if not reference:
            raise Failed("the booking has no reference: is migration 0005 deployed?")
        checked = request(root, "GET", f"/tickets/verify/{reference}")  # no login, like a phone scanning the QR
        if not checked["paid"] or checked["seats"] != state["booking"]["seats"]:
            raise Failed("the check page does not match the booking")
        return f"reference {reference} is a valid paid ticket"

    def create_room():
        room = request(root, "POST", "/rooms", state["host"], body={"name": "Smoke", "match_id": "smoke"})
        state["room"] = room["id"]
        request(root, "POST", f"/rooms/{room['id']}/join", state["fan"])
        return "host made it, fan joined"

    def open_window():
        window = request(root, "POST", f"/rooms/{state['room']}/windows", state["host"],
                         body={"type": "next_over_wicket", "points": 10, "lock_seconds": 60})
        state["window"] = window["id"]
        return "open for 60 seconds"

    def call():
        request(root, "POST", f"/windows/{state['window']}/calls", state["fan"],
                body={"choice": "yes"}, key=str(uuid.uuid4()))
        return "the fan called yes"

    def settle():
        request(root, "POST", f"/windows/{state['window']}/close", state["host"])
        result = request(root, "POST", f"/windows/{state['window']}/settle", state["host"],
                         body={"correct_choice": "yes"})
        if result["winners"] != 1:
            raise Failed(f"expected 1 winner, got {result['winners']}")
        return "closed early and settled, 1 winner"

    def leaderboard():
        rows = request(root, "GET", f"/rooms/{state['room']}/leaderboard", state["fan"])
        top = rows[0]
        if (top["name"], top["points"]) != ("Smoke fan", 10):
            raise Failed(f"expected Smoke fan with 10 points, got {top['name']} with {top['points']}")
        return "Smoke fan leads with 10 points"

    def save_account():
        # a new random username and password each run; the password is never printed
        state["username"] = f"smoke_{secrets.token_hex(5)}"
        state["password"] = secrets.token_urlsafe(18)
        me = request(root, "GET", "/me", state["fan"])
        saved = request(root, "POST", "/auth/account", state["fan"],
                        body={"username": state["username"], "password": state["password"]}, expect=(200, 404))
        if "username" not in saved:
            raise Failed("no /auth/account: is the new server code deployed (and migration 0006 run)?")
        if saved["user_id"] != me["user_id"] or saved["username"] != state["username"]:
            raise Failed("saving the account changed the user")
        state["fan_id"] = me["user_id"]
        return f"the fan is now account {state['username']}, same user"

    def sign_in():
        wrong = request(root, "POST", "/auth/login", body={"username": state["username"], "password": "not-the-password"},
                        expect=(401,))
        unknown = request(root, "POST", "/auth/login", body={"username": f"x{state['username']}", "password": state["password"]},
                          expect=(401,))
        if wrong != unknown:
            raise Failed("a wrong password and an unknown username were answered differently")
        # a clean sign-in, with no token: like a new browser
        reply = request(root, "POST", "/auth/login", body={"username": state["username"].upper(), "password": state["password"]})
        if reply["user_id"] != state["fan_id"]:
            raise Failed("signing in gave a different user")
        me = request(root, "GET", "/me", reply["token"])
        rows = request(root, "GET", "/tickets/me", reply["token"])
        if state["booking"]["reference"] not in [r["ticket"]["reference"] for r in rows if r["ticket"]]:
            raise Failed("the signed-in account does not have the ticket")
        if me["points"] != 10:
            raise Failed(f"expected 10 points after signing in, got {me['points']}")
        return "same user back, with the ticket and 10 points; wrong password and unknown name look the same"

    steps = [("guest login", guest_login), ("list events", list_events), ("hold", hold), ("pay", pay),
             ("ticket", ticket), ("verify ticket", verify), ("create room", create_room), ("open window", open_window), ("call", call),
             ("settle", settle), ("leaderboard", leaderboard), ("save account", save_account), ("sign in", sign_in)]
    failed = False
    for name, work in steps:
        if failed:  # each step builds on the one before
            print(f"SKIP  {name}")
            continue
        try:
            print(f"PASS  {name}: {work()}")
        except (Failed, KeyError, IndexError, ValueError) as error:
            print(f"FAIL  {name}: {error}")
            failed = True
    print("All steps passed." if not failed else "Smoke test failed.")
    return 1 if failed else 0


if __name__ == "__main__":
    if len(sys.argv) != 2 or not sys.argv[1].startswith("http"):
        print("Usage: python smoke.py http://127.0.0.1:8000")
        sys.exit(2)
    sys.exit(main(sys.argv[1]))
