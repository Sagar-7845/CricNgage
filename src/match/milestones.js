// Milestone Call: in the middle overs, every 3 overs, 2 or 3 yes or no calls made from the live
// state of the innings (a batter reaching 50, the partnership reaching 50 before a wicket, the
// team reaching a round number by the end of the span). Each settles as soon as it is decided,
// and pays 10 divided by its chance, estimated from the IPL archive (data/ipl-milestones.json).
// Points only. Pure functions and a reducer over the event log; no timers, no DOM.
import { isWicketKind } from './cricsheet.js';

export const MILESTONE_SECONDS = 30;
export const SPAN_OVERS = 3;
export const BASE_POINTS = 10;
export const RECENT_LIMIT = 8;
const MIN_P = 0.05;
const MAX_P = 0.95;

export const clampChance = (p) => Math.min(MAX_P, Math.max(MIN_P, p));
export const milestonePoints = (p) => Math.round(BASE_POINTS / clampChance(p));
const ratio = ([hit, total] = [0, 0]) => (hit + 1) / (total + 2); // lightly smoothed

/** A bucket with fewer samples than this is too thin: the innings-specific chance falls back to the all-innings one. */
export const MIN_SAMPLES = 200;
const inningsIdx = (innings) => (innings === 2 ? 1 : 0);
const ratioFor = (by, all, innings, key) => {
  const own = by?.[inningsIdx(innings)]?.[key];
  return ratio(own && own[1] >= MIN_SAMPLES ? own : all?.[key]);
};

/** The innings as it stands in the log: score, wickets, partnership and who is at the crease. */
export function inningsState(events, innings) {
  const s = { innings, runs: 0, wickets: 0, legalBalls: 0, partnership: 0, scores: new Map(), out: new Set(), last: null, team: null, ended: false };
  for (const e of events) {
    if (e.type === 'innings-start' && e.innings === innings) s.team = e.battingTeam;
    if (e.type === 'innings-end' && e.innings === innings) s.ended = true;
    if (e.type !== 'ball' || e.innings !== innings) continue;
    s.runs += e.runs.total;
    s.partnership += e.runs.total;
    if (e.legal) s.legalBalls += 1;
    s.scores.set(e.batter, (s.scores.get(e.batter) ?? 0) + e.runs.batter);
    if (!s.scores.has(e.nonStriker)) s.scores.set(e.nonStriker, 0);
    for (const w of e.wickets) {
      if (isWicketKind(w.kind)) {
        s.wickets += 1;
        s.partnership = 0;
        s.out.add(w.playerOut);
      }
    }
    s.last = e;
  }
  return s;
}

const wicketBucket = (w) => (w <= 1 ? 0 : w <= 3 ? 1 : 2);

/** Chance that a team with `wickets` down after `completed` overs adds at least `need` in the next 3 overs. */
export function totalChance(data, completed, wickets, need, innings = null) {
  const own = innings ? data.spanBy?.[inningsIdx(innings)]?.[completed]?.[wicketBucket(wickets)] : null;
  const ownTotal = own ? own.reduce((a, c) => a + c, 0) : 0;
  const hist = ownTotal >= MIN_SAMPLES ? own : data.span?.[completed]?.[wicketBucket(wickets)];
  if (!hist) return 0.5;
  let all = 0;
  let enough = 0;
  hist.forEach((count, r) => {
    all += count;
    if (r >= need) enough += count;
  });
  return all === 0 ? 0.5 : enough / all;
}

/**
 * The calls for the span that starts after `completed` overs. Each is
 * { id, kind, text, chance (that it happens), settle: data to settle it }.
 */
export function generateCalls(events, innings, completed, data) {
  const st = inningsState(events, innings);
  const calls = [];
  const spanEnd = completed + SPAN_OVERS; // the over number the span ends with
  const from = events.length;

  // A team total by the end of the span: the round number the archive says is closest to a coin flip.
  let target = Math.ceil((st.runs + 1) / 10) * 10;
  let bestGap = Infinity;
  for (let n = target; n <= st.runs + 80; n += 10) {
    const gap = Math.abs(totalChance(data, completed, st.wickets, n - st.runs, innings) - 0.5);
    if (gap < bestGap) {
      bestGap = gap;
      target = n;
    }
  }
  const totalCall = (n) => ({
    id: `t-${innings}-${completed}-${n}`,
    kind: 'total',
    text: `${st.team} reach ${n} by the end of over ${spanEnd}`,
    chance: totalChance(data, completed, st.wickets, n - st.runs, innings),
    settle: { kind: 'total', n, endOver: spanEnd - 1, from },
  });
  calls.push(totalCall(target));

  // The batter closest to a fifty (on 25 or more) among those at the crease.
  const crease = st.last ? [st.last.batter, st.last.nonStriker].filter((n) => !st.out.has(n)) : [];
  const near = crease.map((name) => ({ name, runs: st.scores.get(name) ?? 0 })).filter((b) => b.runs >= 25 && b.runs < 50).sort((a, b) => b.runs - a.runs)[0];
  if (near) {
    calls.push({
      id: `b-${innings}-${near.name}`,
      kind: 'batter',
      text: `${near.name} (${near.runs}) reaches 50`,
      chance: ratioFor(data.batter50By, data.batter50, innings, near.runs),
      settle: { kind: 'batter', name: near.name, from },
    });
  }

  // The current partnership getting to 50 before a wicket.
  if (st.partnership >= 10 && st.partnership < 50) {
    calls.push({
      id: `p-${innings}-${st.wickets}`,
      kind: 'partnership',
      text: `The partnership (${st.partnership}) reaches 50 before a wicket`,
      chance: ratioFor(data.partnership50By, data.partnership50, innings, st.partnership),
      settle: { kind: 'partnership', wickets: st.wickets, runs: st.partnership, from },
    });
  }

  if (calls.length < 2) calls.push(totalCall(target + 10));
  return calls.slice(0, 3);
}

/**
 * Where is a call now? 'yes', 'no' or null (not decided yet), from the events after it was made.
 * `call.settle` is the data made by generateCalls.
 */
export function decide(settle, events, innings) {
  let runs = 0; // for a total: runs added since the call was made; the call keeps the start
  let legalInOver = 0;
  let batterRuns = settle.runs ?? 0;
  let partnership = settle.runs ?? 0;
  let wickets = 0;
  const base = settle.kind === 'total' ? inningsState(events.slice(0, settle.from), innings).runs : 0;
  const start = settle.kind === 'batter' ? inningsState(events.slice(0, settle.from), innings).scores.get(settle.name) ?? 0 : 0;
  if (settle.kind === 'batter') batterRuns = start;
  for (let i = settle.from; i < events.length; i++) {
    const e = events[i];
    if (e.type === 'match-end') return 'no';
    if (e.type === 'innings-end') {
      if (e.innings === innings) return 'no';
      continue;
    }
    if (e.type !== 'ball' || e.innings !== innings) continue;
    if (settle.kind === 'total') {
      if (e.over > settle.endOver) return 'no';
      runs += e.runs.total;
      if (base + runs >= settle.n) return 'yes';
      if (e.over === settle.endOver && e.legal) {
        legalInOver += 1;
        if (legalInOver >= 6) return 'no';
      }
    } else if (settle.kind === 'batter') {
      if (e.batter === settle.name) {
        batterRuns += e.runs.batter;
        if (batterRuns >= 50) return 'yes';
      }
      if (e.wickets.some((w) => isWicketKind(w.kind) && w.playerOut === settle.name)) return 'no';
    } else {
      partnership += e.runs.total;
      if (partnership >= 50) return 'yes';
      wickets += e.wickets.filter((w) => isWicketKind(w.kind)).length;
      if (wickets > 0) return 'no';
    }
  }
  return null;
}

/** Display options for a call: Yes and No, each with its chance and the points it pays. */
export function optionsFor(call) {
  return [
    { id: 'yes', label: 'Yes', chance: call.chance, points: milestonePoints(call.chance) },
    { id: 'no', label: 'No', chance: 1 - call.chance, points: milestonePoints(1 - call.chance) },
  ];
}

export function createMilestoneState() {
  return { processed: 0, window: null, live: [], history: [], total: 0, skipped: null };
}

const lockWindow = (state) => {
  const w = state.window;
  if (!w) return state;
  const made = w.calls
    .filter((c) => w.choices[c.id])
    .map((c) => ({ ...c, choice: w.choices[c.id], points: milestonePoints(w.choices[c.id] === 'yes' ? c.chance : 1 - c.chance), windowId: w.id, innings: w.innings }));
  return { ...state, window: null, live: [...state.live, ...made] };
};

function settleLive(state, events) {
  const rows = [];
  const live = [];
  for (const c of state.live) {
    const d = decide(c.settle, events, c.innings);
    if (d === null) {
      live.push(c);
      continue;
    }
    const won = d === c.choice;
    rows.push({ key: c.id, label: `${c.choice === 'yes' ? 'Yes' : 'No'}: ${c.text}`, text: `${c.text}: ${d === 'yes' ? 'it happened' : 'it did not'}.`, won, points: won ? c.points : 0 });
  }
  if (rows.length === 0) return state;
  const total = rows.reduce((a, r) => a + r.points, 0);
  const entry = { id: `ms-${rows.map((r) => r.key).join('+')}`, title: 'Milestone Call', subtitle: `${rows.length} call${rows.length === 1 ? '' : 's'} decided`, rows, total, anyWon: rows.some((r) => r.won), totalLabel: 'Milestone Call' };
  return { ...state, live, history: [entry, ...state.history].slice(0, RECENT_LIMIT), total: state.total + total };
}

/**
 * Advance the Milestone engine over every event not yet seen.
 * @param {{ events: Array, data: object, now: number, maxOvers: number, blocked: boolean, fresh?: boolean, opensBefore: (n:number)=>boolean }} input
 *   `opensBefore(n)`: does a Milestone window open before over n (from 1)? (see phases.js)
 */
export function stepMilestones(state, { events, data, now, maxOvers, blocked, fresh = true, opensBefore }) {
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
    if (s.window && e.innings === s.window.innings && e.over >= s.window.completed) s = lockWindow(s); // the span has started: calls lock
    if (!e.legal) continue;
    legal.set(key(e), (legal.get(key(e)) ?? 0) + 1);
    if (legal.get(key(e)) !== 6) continue;
    const next = events[i + 1];
    const innEnds = next && (next.type === 'innings-end' || next.type === 'match-end');
    const completed = e.over + 1;
    if (innEnds || completed >= maxOvers || !opensBefore(completed + 1)) continue;
    s = lockWindow(s);
    if (!fresh) continue;
    if (blocked) {
      s = { ...s, skipped: { id: `m-${e.innings}-${completed}` } };
      continue;
    }
    const upTo = events.slice(0, i + 1);
    s = { ...s, skipped: null, window: { id: `m-${e.innings}-${completed}`, innings: e.innings, completed, openedAt: now, seconds: MILESTONE_SECONDS, calls: generateCalls(upTo, e.innings, completed, data), choices: {} } };
  }
  s = { ...s, processed: events.length };
  return settleLive(s, events);
}

/** Reducer: 'events' (see stepMilestones), 'choose' { call, choice } (tap again to clear), 'lock', 'expire', 'clear-skipped'. */
export function milestoneReducer(state, action) {
  switch (action.type) {
    case 'events':
      return stepMilestones(state, action);
    case 'choose': {
      if (!state.window) return state;
      const choices = { ...state.window.choices };
      if (choices[action.call] === action.choice) delete choices[action.call];
      else choices[action.call] = action.choice;
      return { ...state, window: { ...state.window, choices } };
    }
    case 'lock':
    case 'expire':
      return lockWindow(state);
    case 'clear-skipped':
      return state.skipped ? { ...state, skipped: null } : state;
    case 'reset':
      // The Demo Tour jumped: settle live calls the log already decides, drop the rest, forget windows (the overs between were skipped), keep what was earned.
      return { ...(action.events ? settleLive(state, action.events) : state), processed: action.processed, window: null, live: [], skipped: null };
    default:
      return state;
  }
}
