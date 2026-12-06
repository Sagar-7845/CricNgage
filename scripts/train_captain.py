"""Train the models behind Captain's Call from the Cricsheet IPL archive.

Usage (from the project root):
    pip install pandas scikit-learn          # only if they are missing
    python scripts/train_captain.py <folder with the archive's .json files> [output.json]

Writes src/data/captain-model.json (or the path given). The archive itself is never committed.

(a) A logistic regression for the win probability of the chasing team in the second innings,
    from runs needed, balls left and wickets in hand (plus the required run rate they imply).
(b) Expected runs per death over (overs 16 to 20) for each bowler, shrunk towards the league
    average when the bowler has bowled few death overs.
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, brier_score_loss, log_loss
from sklearn.preprocessing import StandardScaler

SHRINK_BALLS = 48        # a bowler's death-over record counts for this many balls of league average
MIN_CAREER_BALLS = 60    # bowlers with fewer legal balls in the archive are left out of the file
DEATH_FROM, DEATH_TO = 15, 19   # zero-based over indexes: overs 16 to 20
FEATURES = ["runs_needed", "balls_left", "wickets_in_hand", "required_rate"]


def load_matches(folder):
    for path in sorted(Path(folder).glob("*.json")):
        with open(path, encoding="utf-8") as f:
            yield path.stem, json.load(f)


def bowler_runs(delivery):
    """Runs charged to the bowler: off the bat plus wides and no-balls (not byes or leg byes)."""
    extras = delivery.get("extras", {})
    return delivery["runs"]["batter"] + extras.get("wides", 0) + extras.get("noballs", 0)


def is_legal(delivery):
    extras = delivery.get("extras", {})
    return "wides" not in extras and "noballs" not in extras


def chase_rows(match_id, match):
    """One row per legal ball of a second innings: the state after the ball and whether the chasers won."""
    info = match["info"]
    outcome = info.get("outcome", {})
    if "winner" not in outcome or outcome.get("method"):
        return []  # no result, tie or a rain-affected result: no clean label
    innings = [i for i in match["innings"] if not i.get("super_over")]
    if len(innings) < 2 or "target" not in innings[1]:
        return []
    inn = innings[1]
    target = inn["target"]["runs"]
    won = int(outcome["winner"] == inn["team"])
    rows = []
    runs = wickets = balls = 0
    for over in inn["overs"]:
        for d in over["deliveries"]:
            runs += d["runs"]["total"]
            wickets += sum(1 for w in d.get("wickets", []) if w["kind"] not in ("retired hurt", "retired not out"))
            if is_legal(d):
                balls += 1
            needed, left, in_hand = target - runs, 120 - balls, 10 - wickets
            if needed <= 0 or left <= 0 or in_hand <= 0:
                break
            rows.append((match_id, needed, left, in_hand, 6 * needed / left, won))
    return rows


def death_overs(match):
    """(bowler, runs, legal balls) for each bowler in each death over of each non-super-over innings."""
    for inn in match["innings"]:
        if inn.get("super_over"):
            continue
        for index, over in enumerate(inn["overs"]):
            if DEATH_FROM <= index <= DEATH_TO:
                per = {}
                for d in over["deliveries"]:
                    r = per.setdefault(d["bowler"], [0, 0])
                    r[0] += bowler_runs(d)
                    r[1] += 1 if is_legal(d) else 0
                for bowler, (runs, balls) in per.items():
                    yield bowler, runs, balls


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    folder = sys.argv[1]
    out_path = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).resolve().parent.parent / "src" / "data" / "captain-model.json"

    rows, death, career = [], [], {}
    n_matches = 0
    for match_id, match in load_matches(folder):
        n_matches += 1
        rows.extend(chase_rows(match_id, match))
        for inn in match["innings"]:
            if inn.get("super_over"):
                continue
            for over in inn["overs"]:
                for d in over["deliveries"]:
                    if is_legal(d):
                        career[d["bowler"]] = career.get(d["bowler"], 0) + 1
        for bowler, runs, balls in death_overs(match):
            death.append((match_id, bowler, runs, balls))

    chase = pd.DataFrame(rows, columns=["match", *FEATURES, "won"])
    overs = pd.DataFrame(death, columns=["match", "bowler", "runs", "balls"])

    # Hold out a fifth of the matches (every fifth match id in sorted order) to measure honestly.
    ids = sorted(chase["match"].unique())
    test_ids = set(ids[::5])
    train, test = chase[~chase["match"].isin(test_ids)], chase[chase["match"].isin(test_ids)]

    scaler = StandardScaler().fit(train[FEATURES])
    model = LogisticRegression(max_iter=1000).fit(scaler.transform(train[FEATURES]), train["won"])
    p = model.predict_proba(scaler.transform(test[FEATURES]))[:, 1]
    accuracy = accuracy_score(test["won"], p > 0.5)
    print(f"Matches read: {n_matches}; second-innings states: {len(chase)} from {len(ids)} matches with a result")
    print(f"Win probability model, held-out matches ({len(test_ids)}): accuracy {accuracy:.3f}, log loss {log_loss(test['won'], p):.3f}, Brier {brier_score_loss(test['won'], p):.3f}")
    print(f"  (always guessing the chasing side's overall win rate would score {max(test['won'].mean(), 1 - test['won'].mean()):.3f})")

    # The final model uses every match.
    scaler = StandardScaler().fit(chase[FEATURES])
    model = LogisticRegression(max_iter=1000).fit(scaler.transform(chase[FEATURES]), chase["won"])

    def estimates(frame):
        """Runs per death over for each bowler, shrunk towards the league average, plus that average."""
        total = frame.groupby("bowler")[["runs", "balls"]].sum()
        league = frame["runs"].sum() / frame["balls"].sum()
        shrunk = (total["runs"] + SHRINK_BALLS * league) / (total["balls"] + SHRINK_BALLS)
        return league, shrunk, total

    # Does shrinking help? Predict held-out full death overs by each bowler from the training overs.
    d_train, d_test = overs[~overs["match"].isin(test_ids)], overs[overs["match"].isin(test_ids)]
    league_tr, shrunk_tr, _ = estimates(d_train)
    full = d_test[d_test["balls"] == 6]
    known = full[full["bowler"].isin(shrunk_tr.index)]
    mae_league = (known["runs"] - 6 * league_tr).abs().mean()
    mae_shrunk = (known["runs"] - 6 * known["bowler"].map(shrunk_tr)).abs().mean()
    print(f"Death over estimate on {len(known)} held-out overs: mean error {mae_shrunk:.2f} runs (shrunk) vs {mae_league:.2f} (league average only)")

    league, shrunk, total = estimates(overs)
    bowlers = {}
    for name, balls_total in career.items():
        if balls_total < MIN_CAREER_BALLS:
            continue
        death_balls = int(total["balls"].get(name, 0))
        est = float(shrunk.get(name, league)) * 6
        bowlers[name] = {"exp": round(est, 2), "deathOvers": round(death_balls / 6, 1)}
    print(f"League average in death overs: {6 * league:.2f} runs per over. Bowlers in the file: {len(bowlers)}")

    out = {
        "note": "Model trained on past IPL matches",
        "matches": n_matches,
        "winProbability": {
            "features": FEATURES,
            "mean": [round(float(x), 6) for x in scaler.mean_],
            "scale": [round(float(x), 6) for x in scaler.scale_],
            "coef": [round(float(x), 6) for x in model.coef_[0]],
            "intercept": round(float(model.intercept_[0]), 6),
            "heldOutAccuracy": round(float(accuracy), 3),
        },
        "league": {"deathRunsPerOver": round(6 * float(league), 2), "shrinkBalls": SHRINK_BALLS},
        "bowlers": dict(sorted(bowlers.items())),
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=1)
        f.write("\n")
    print(f"Wrote {out_path}")


if __name__ == "__main__":
    main()
