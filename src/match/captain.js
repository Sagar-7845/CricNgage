// Captain's Call: in overs 16 to 20, supporters of the bowling team choose who bowls the next
// over. The choice is judged against the real captain's, using a model trained on past IPL
// matches (scripts/train_captain.py): expected runs conceded in the first innings, the change in
// win probability in the second. It judges the decision, not the luck. Pure. Points only.
import { shortName } from './cricsheet.js';
import { inningsTeams } from './drs.js';
import { overOutcome, verdictView as callsVerdictView } from './overCall.js';

export const CAPTAIN_SECONDS = 30;
export const MAX_OVERS_EACH = 4;
export const FIRST_CAPTAIN_OVER = 16;
/** Points per 0.5 runs saved (first innings), and per percentage point of win probability (second). */
export const POINTS_PER_HALF_RUN = 5;
export const POINTS_PER_PERCENT = 5;
/** What you get for taking part, whatever the result. */
export const PARTICIPATION_POINTS = 2;

/** Is Captain's Call due before the over about to start (numbered from 1) for a fan of `team`? */
export function opensCaptain(nextOver, innings, team, events) {
  if (!team || nextOver < FIRST_CAPTAIN_OVER) return false;
  return inningsTeams(events, innings)?.bowling === team;
}

/** Each bowler's figures in an innings: the overs they bowled in, legal balls, runs charged and wickets. */
export function bowlingFigures(events, innings) {
  const by = new Map();
  for (const e of events) {
    if (e.type !== 'ball' || e.innings !== innings) continue;
    const f = by.get(e.bowler) ?? { name: e.bowler, overs: new Set(), balls: 0, runs: 0, wickets: 0 };
    f.overs.add(e.over);
    if (e.legal) f.balls += 1;
    f.runs += e.runs.batter + (e.extras?.wides ?? 0) + (e.extras?.noballs ?? 0);
    f.wickets += e.wickets.filter((w) => w.bowlerCredit).length;
    by.set(e.bowler, f);
  }
  return by;
}

export const oversText = (balls) => `${Math.floor(balls / 6)}${balls % 6 ? `.${balls % 6}` : ''}`;

/**
 * The bowlers a captain can pick for the over after `completed` overs: the bowling side's
 * bowlers (anyone who has bowled in the match, or the model knows as a bowler) with overs left
 * (at most 4 each) and not the bowler of the over just bowled. Sorted by overs left, then name.
 * @returns {Array<{ name, short, oversLeft, figures: { overs, runs, wickets } }>}
 */
export function eligibleBowlers({ events, innings, squad, model, completed }) {
  const figs = bowlingFigures(events, innings);
  const lastOver = events.filter((e) => e.type === 'ball' && e.innings === innings && e.over === completed - 1);
  const previous = lastOver.at(-1)?.bowler ?? null;
  const names = new Set(squad.filter((n) => model?.bowlers?.[n] || figs.has(n)));
  const out = [];
  for (const name of names) {
    const f = figs.get(name);
    const oversLeft = MAX_OVERS_EACH - (f ? f.overs.size : 0);
    if (oversLeft <= 0 || name === previous) continue;
    out.push({
      name,
      short: shortName(name),
      oversLeft,
      figures: { overs: oversText(f?.balls ?? 0), runs: f?.runs ?? 0, wickets: f?.wickets ?? 0 },
    });
  }
  return out.sort((a, b) => b.oversLeft - a.oversLeft || a.short.localeCompare(b.short));
}

/** Why a bowler cannot bowl the next over (for tests and messages), or null. */
export function ineligibleReason({ events, innings, name, completed }) {
  const f = bowlingFigures(events, innings).get(name);
  const lastOver = events.filter((e) => e.type === 'ball' && e.innings === innings && e.over === completed - 1);
  if (lastOver.at(-1)?.bowler === name) return 'bowled the previous over';
  if (f && f.overs.size >= MAX_OVERS_EACH) return 'has bowled 4 overs';
  return null;
}

// ----- the model -----

/** Expected runs conceded in a death over by this bowler (league average if the model does not know them). */
export const expectedRuns = (model, name) => model.bowlers[name]?.exp ?? model.league.deathRunsPerOver;

/** The model's chance that the chasing side wins, from runs needed, balls left and wickets in hand. */
export function winProbability(model, { needed, ballsLeft, wicketsInHand }) {
  if (needed <= 0) return 1;
  if (ballsLeft <= 0 || wicketsInHand <= 0) return 0;
  const m = model.winProbability;
  const x = [needed, ballsLeft, wicketsInHand, (6 * needed) / ballsLeft];
  const z = x.reduce((a, v, i) => a + ((v - m.mean[i]) / m.scale[i]) * m.coef[i], m.intercept);
  return 1 / (1 + Math.exp(-z));
}

/** The chase before the next over: runs needed, balls left, wickets in hand. Null in the first innings. */
export function chaseState(events, innings, completed, info) {
  const start = events.find((e) => e.type === 'innings-start' && e.innings === innings);
  if (!start?.target) return null;
  let runs = 0;
  let wickets = 0;
  let legal = 0;
  for (const e of events) {
    if (e.type !== 'ball' || e.innings !== innings) continue;
    runs += e.runs.total;
    wickets += e.wickets.filter((w) => w.kind !== 'retired hurt' && w.kind !== 'retired not out').length;
    if (e.legal) legal += 1;
  }
  return { needed: start.target.runs - runs, ballsLeft: info.overs * 6 - legal, wicketsInHand: 10 - wickets };
}

/**
 * Score one choice by the model: expected runs conceded, and (second innings) the chasing side's
 * win probability after those runs are added. Never uses what actually happened in the over.
 */
export function evaluateChoice(model, name, state) {
  const expRuns = expectedRuns(model, name);
  if (!state) return { name, expRuns, chaseWin: null };
  const after = { needed: state.needed - expRuns, ballsLeft: Math.max(0, state.ballsLeft - 6), wicketsInHand: state.wicketsInHand };
  return { name, expRuns, chaseWin: winProbability(model, after) };
}

/**
 * Points for beating the real captain's choice: 5 per 0.5 runs saved (first innings) or 5 per
 * percentage point of win probability taken off the chasing side (second innings); at least 2
 * for taking part. Whether the over actually went well plays no part.
 */
export function captainPoints(user, real) {
  const second = user.chaseWin !== null && real.chaseWin !== null;
  const edge = second ? (real.chaseWin - user.chaseWin) * 100 : real.expRuns - user.expRuns;
  const earned = second ? edge * POINTS_PER_PERCENT : (edge / 0.5) * POINTS_PER_HALF_RUN;
  return { points: Math.max(PARTICIPATION_POINTS, Math.round(earned)), edge, unit: second ? 'win probability points' : 'runs', beat: edge > 0 };
}

/** The bowler who really bowled the over after `completed` overs, or null while it has not started. */
export function realCaptainChoice(events, innings, completed) {
  return events.find((e) => e.type === 'ball' && e.innings === innings && e.over === completed)?.bowler ?? null;
}

// ----- window and settlement -----

export function createCaptainState() {
  return { processed: 0, window: null, live: [], history: [], total: 0, skipped: null };
}

const idFor = (innings, completed) => `c-${innings}-${completed}`;
const RECENT_LIMIT = 8;

function lockWindow(state) {
  const w = state.window;
  if (!w) return state;
  const taken = w.choice ? [...state.live, { id: w.id, innings: w.innings, completed: w.completed, choice: w.choice, state: w.state, options: w.options }] : state.live;
  return { ...state, window: null, live: taken };
}

const pct = (p) => (p === null ? null : Math.round(p * 1000) / 10);

/** Settle live choices whose real over is finished. `model` and `info` come from the feed. */
function settleLive(state, events, model, info) {
  const live = [];
  let history = state.history;
  let total = state.total;
  for (const c of state.live) {
    const out = overOutcome(events, c.innings, c.completed);
    const realName = realCaptainChoice(events, c.innings, c.completed);
    if (!out.finished || !realName) {
      live.push(c);
      continue;
    }
    const user = evaluateChoice(model, c.choice, c.state);
    const real = evaluateChoice(model, realName, c.state);
    const r = captainPoints(user, real);
    const end = overActual(events, c.innings, c.completed);
    total += r.points;
    history = [
      { id: c.id, innings: c.innings, completed: c.completed, choice: c.choice, realName, user, real, points: r.points, edge: r.edge, unit: r.unit, beat: r.beat, actual: end },
      ...history,
    ].slice(0, RECENT_LIMIT);
  }
  if (live.length === state.live.length && history === state.history) return state;
  return { ...state, live, history, total };
}

/** What the real over actually produced: runs, wickets (for display only; never used to score). */
function overActual(events, innings, over) {
  let runs = 0;
  let wickets = 0;
  for (const e of events) {
    if (e.type !== 'ball' || e.innings !== innings || e.over !== over) continue;
    runs += e.runs.total;
    wickets += e.wickets.filter((w) => w.bowlerCredit).length;
  }
  return { runs, wickets };
}

/**
 * Advance over events not yet seen. `opensBefore(n, innings)` says whether Captain's Call is due
 * before over n for this fan. Mirrors stepCalls: opens at the 6th legal ball, locks when the next over starts.
 * @param {{ events, info, model, now, blocked, fresh?, squadOf: (team) => string[], opensBefore }} input
 */
export function stepCaptain(state, { events, info, model, now, blocked, fresh = true, squadOf, opensBefore }) {
  let s = state;
  const legal = new Map();
  const key = (e) => `${e.innings}-${e.over}`;
  for (let i = 0; i < s.processed; i++) {
    const e = events[i];
    if (e.type === 'ball' && e.legal) legal.set(key(e), (legal.get(key(e)) ?? 0) + 1);
  }
  for (let i = s.processed; i < events.length; i++) {
    const e = events[i];
    if (e.type !== 'ball') continue;
    if (s.window && e.innings === s.window.innings && e.over >= s.window.completed) s = lockWindow(s);
    if (!e.legal) continue;
    legal.set(key(e), (legal.get(key(e)) ?? 0) + 1);
    if (legal.get(key(e)) !== 6) continue;
    const next = events[i + 1];
    const innEnds = next && (next.type === 'innings-end' || next.type === 'match-end');
    const completed = e.over + 1;
    if (innEnds || completed >= info.overs || !opensBefore(completed + 1, e.innings)) continue;
    s = lockWindow(s);
    if (!fresh) continue;
    if (blocked) {
      s = { ...s, skipped: { id: idFor(e.innings, completed) } };
      continue;
    }
    const upTo = events.slice(0, i + 1);
    const teams = inningsTeams(events, e.innings);
    const options = eligibleBowlers({ events: upTo, innings: e.innings, squad: squadOf(teams.bowling), model, completed });
    if (options.length === 0) continue;
    s = { ...s, skipped: null, window: { id: idFor(e.innings, completed), innings: e.innings, completed, openedAt: now, seconds: CAPTAIN_SECONDS, options, choice: null, state: chaseState(upTo, e.innings, completed, info) } };
  }
  return settleLive({ ...s, processed: events.length }, events, model, info);
}

/** Reducer: 'events' (see stepCaptain), 'choose' { name } (tap again to clear), 'lock', 'expire', 'clear-skipped', 'reset'. */
export function captainReducer(state, action) {
  switch (action.type) {
    case 'events':
      return stepCaptain(state, action);
    case 'choose': {
      const w = state.window;
      if (!w || !w.options.some((o) => o.name === action.name)) return state;
      return { ...state, window: { ...w, choice: w.choice === action.name ? null : action.name } };
    }
    case 'lock':
    case 'expire':
      return lockWindow(state);
    case 'clear-skipped':
      return state.skipped ? { ...state, skipped: null } : state;
    case 'reset':
      return { ...(action.events ? settleLive(state, action.events, action.model, action.info) : state), processed: action.processed, window: null, live: [], skipped: null };
    default:
      return state;
  }
}

/** A settled choice as the generic verdict pop-up. Always carries the model line. */
export function verdictView(h) {
  const second = h.user.chaseWin !== null;
  const est = (x) => (second ? `${x.expRuns.toFixed(1)} runs, chasing side ${pct(x.chaseWin)}% to win` : `${x.expRuns.toFixed(1)} runs expected`);
  const edge = Math.abs(h.edge);
  const edgeText = second ? `${edge.toFixed(1)} points of win probability` : `${edge.toFixed(1)} runs`;
  const same = h.choice === h.realName;
  return {
    id: `captain-${h.id}`,
    title: "Captain's Call",
    subtitle: same ? 'You chose the same bowler as the real captain' : h.beat ? `Your choice beat the real captain by ${edgeText}` : `The real captain's choice was better by ${edgeText}`,
    rows: [
      {
        key: 'captain',
        label: `You: ${shortName(h.choice)}. Real captain: ${shortName(h.realName)}`,
        text: `You ${est(h.user)}. Real ${est(h.real)}.`,
        won: h.beat,
        points: h.points,
        result: h.beat ? 'Beat' : same ? 'Same' : 'Behind',
        detail: [`Your choice: ${shortName(h.choice)}, ${est(h.user)}`, `Real captain: ${shortName(h.realName)}, ${est(h.real)}`, `The over went for ${h.actual.runs} with ${h.actual.wickets} wicket${h.actual.wickets === 1 ? '' : 's'}`],
      },
    ],
    total: h.points,
    anyWon: h.beat,
    totalLabel: "Captain's Call",
    notes: ['Model trained on past IPL matches', 'Judged on the decision, not the luck of the over'],
  };
}

/**
 * Captain's Call and Next Over Call settle on the same over: one verdict pop-up with both
 * results. They are still two entries (two ledger records); only the pop-up is shared.
 * @param h a Captain's Call history entry   @param c the Next Over Call history entry for the same over
 * @param tally optional { [category]: { right, total } } for the room
 */
export function deathVerdict(h, c, tally = null) {
  const cap = verdictView(h);
  const over = callsVerdictView(c, tally);
  return {
    id: `death-${h.id}`,
    title: `Death over ${h.completed + 1}`,
    subtitle: `${cap.subtitle}. ${over.subtitle}`,
    rows: [...cap.rows, ...over.rows],
    total: cap.total + over.total,
    anyWon: cap.anyWon || over.anyWon,
    totalLabel: 'Death over',
    notes: cap.notes,
  };
}
