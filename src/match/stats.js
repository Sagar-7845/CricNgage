// Everything the Match Room shows is derived from the event log. Pure functions.
import { isWicketKind } from './cricsheet.js';

export const overs = (legalBalls) => `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
const rate = (runs, legalBalls) => (legalBalls === 0 ? 0 : (runs * 6) / legalBalls);

/** Runs a bowler concedes on a ball: everything except byes, leg byes and penalties. */
export function bowlerRuns(ball) {
  const e = ball.extras;
  return ball.runs.total - (e.byes ?? 0) - (e.legbyes ?? 0) - (e.penalty ?? 0);
}

/** Batting and bowling figures, plus who dismissed whom, from `events[0..upto)`. */
export function playerStats(events, upto = events.length) {
  const batters = new Map();
  const bowlers = new Map();
  const dismissals = new Map(); // "bowler|batter" -> count
  const bat = (n) => batters.get(n) ?? (batters.set(n, { runs: 0, balls: 0, fours: 0, sixes: 0, out: false }), batters.get(n));
  const bowl = (n) => bowlers.get(n) ?? (bowlers.set(n, { runs: 0, legalBalls: 0, wickets: 0 }), bowlers.get(n));

  for (let i = 0; i < upto; i++) {
    const e = events[i];
    if (e.type !== 'ball') continue;
    const b = bat(e.batter);
    bat(e.nonStriker);
    b.runs += e.runs.batter;
    if (!e.extras.wides) b.balls += 1;
    if (e.runs.batter === 4 && !e.extras.wides) b.fours += 1;
    if (e.runs.batter === 6) b.sixes += 1;
    const w = bowl(e.bowler);
    w.runs += bowlerRuns(e);
    if (e.legal) w.legalBalls += 1;
    for (const wk of e.wickets) {
      if (isWicketKind(wk.kind)) bat(wk.playerOut).out = true;
      if (wk.bowlerCredit) {
        w.wickets += 1;
        const key = `${e.bowler}|${wk.playerOut}`;
        dismissals.set(key, (dismissals.get(key) ?? 0) + 1);
      }
    }
  }
  return { batters, bowlers, dismissals };
}

/** The live scoreboard for the innings in progress (or just finished). */
export function scoreboard(events, info) {
  let start = null;
  for (let i = events.length - 1; i >= 0; i--) {
    if (events[i].type === 'innings-start') {
      start = i;
      break;
    }
  }
  if (start === null) return { started: false, teams: info.teams };

  const inn = events[start];
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let last = null;
  let ended = false;
  for (let i = start + 1; i < events.length; i++) {
    const e = events[i];
    if (e.type === 'ball') {
      runs += e.runs.total;
      wickets += e.wickets.filter((w) => isWicketKind(w.kind)).length;
      if (e.legal) legalBalls += 1;
      last = e;
    } else if (e.type === 'innings-end') ended = true;
  }

  const { batters, bowlers } = playerStats(events);
  const maxBalls = (inn.target?.overs ?? info.overs) * 6;
  const target = inn.target?.runs ?? null;
  const ballsLeft = maxBalls - legalBalls;
  const need = target === null ? null : Math.max(target - runs, 0);
  const matchOver = events[events.length - 1]?.type === 'match-end';

  return {
    started: true,
    innings: inn.innings,
    battingTeam: inn.battingTeam,
    bowlingTeam: inn.bowlingTeam,
    runs,
    wickets,
    legalBalls,
    overs: overs(legalBalls),
    maxOvers: maxBalls / 6,
    runRate: rate(runs, legalBalls),
    target,
    need,
    ballsLeft,
    requiredRate: target === null || ballsLeft <= 0 ? null : (need * 6) / ballsLeft,
    batter: last ? { name: last.batter, ...batters.get(last.batter) } : null,
    nonStriker: last ? { name: last.nonStriker, ...batters.get(last.nonStriker) } : null,
    bowler: last ? { name: last.bowler, ...bowlers.get(last.bowler) } : null,
    lastBall: last,
    inningsEnded: ended,
    matchOver,
    result: matchOver ? events[events.length - 1].result : null,
  };
}

/** Short outcome text for a ball: "4", "W", "1wd", "2lb", "0". */
export function ballOutcome(ball) {
  if (ball.wickets.some((w) => isWicketKind(w.kind))) return 'W';
  const e = ball.extras;
  if (e.wides) return `${ball.runs.total}wd`;
  if (e.noballs) return `${ball.runs.total}nb`;
  if (e.legbyes) return `${ball.runs.total}lb`;
  if (e.byes) return `${ball.runs.total}b`;
  return String(ball.runs.total);
}

/** How one bowler fared against one batter in `events[0..upto)`. */
export function contestSummary(events, bowler, batter, upto = events.length) {
  const s = { bowler, batter, balls: 0, runs: 0, dots: 0, fours: 0, sixes: 0, dismissed: false, dismissal: null };
  for (let i = 0; i < upto; i++) {
    const e = events[i];
    if (e.type !== 'ball' || e.bowler !== bowler || e.batter !== batter) continue;
    if (!e.extras.wides) s.balls += 1;
    s.runs += e.runs.batter;
    if (e.legal && e.runs.total === 0) s.dots += 1;
    if (e.runs.batter === 4) s.fours += 1;
    if (e.runs.batter === 6) s.sixes += 1;
    const w = e.wickets.find((wk) => wk.playerOut === batter && wk.bowlerCredit);
    if (w) {
      s.dismissed = true;
      s.dismissal = w.kind;
    }
  }
  return s;
}

/** Has the contest finished in the real match: batter out, innings over, or match over? */
export function contestFinished(events, batter, innings) {
  for (const e of events) {
    if (e.type === 'ball' && e.innings === innings && e.wickets.some((w) => w.playerOut === batter && isWicketKind(w.kind))) return true;
    if (e.type === 'innings-end' && e.innings === innings) return true;
  }
  return false;
}
