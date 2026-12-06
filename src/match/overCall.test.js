import { describe, expect, it } from 'vitest';
import data from '../data/ipl-next-over.json';
import {
  WINDOW_SECONDS, answers, callPoints, callReducer, callSummary, createCallState, overOutcome, probabilities, settleCalls, tallyCalls, verdictView,
} from './overCall.js';

// Small hand-made dataset: 100 overs.
const tiny = { overs: 100, runs: [2, 2, 2, 2, 1, 1, 10, 10, 10, 10, 25, 25], wicket: 25, boundary: 80 };
const tinyProbs = probabilities(tiny);

let seq = 0;
const ball = (innings, over, { runs = 0, bat = runs, legal = true, wicket = false } = {}) => ({
  type: 'ball', seq: seq++, innings, over, legal, label: `${over}.1`,
  runs: { batter: bat, extras: runs - bat, total: runs },
  wickets: wicket ? [{ playerOut: 'X', kind: 'bowled' }] : [],
});
const fullOver = (innings, over, per = [0, 1, 0, 4, 0, 1]) => per.map((r) => ball(innings, over, { runs: r }));
const end = (innings) => ({ type: 'innings-end', seq: seq++, innings });
const input = (events, extra = {}) => ({ type: 'events', events, probs: tinyProbs, now: 1000, maxOvers: 20, blocked: false, ...extra });

describe('probabilities', () => {
  it('bands of the runs histogram sum to 1', () => {
    const p = probabilities(tiny);
    expect(p.runs.low + p.runs.mid + p.runs.high).toBeCloseTo(1);
    expect(p.runs.low).toBeCloseTo(0.1);
    expect(p.runs.mid).toBeCloseTo(0.4);
    expect(p.runs.high).toBeCloseTo(0.5);
  });
  it('wicket and boundary are complements', () => {
    const p = probabilities(tiny);
    expect(p.wicket.yes).toBeCloseTo(0.25);
    expect(p.wicket.no).toBeCloseTo(0.75);
    expect(p.boundary.yes + p.boundary.no).toBeCloseTo(1);
  });
  it('the shipped data gives sensible IPL numbers', () => {
    const p = probabilities(data);
    expect(p.runs.low + p.runs.mid + p.runs.high).toBeCloseTo(1);
    expect(p.wicket.yes).toBeGreaterThan(0.2);
    expect(p.wicket.yes).toBeLessThan(0.35);
    expect(p.boundary.yes).toBeGreaterThan(0.5);
    expect(data.overs).toBe(data.runs.reduce((a, b) => a + b, 0));
  });
});

describe('points', () => {
  it('is 10 divided by the probability, rounded', () => {
    expect(callPoints(0.5)).toBe(20);
    expect(callPoints(0.25)).toBe(40);
    expect(callPoints(0.1)).toBe(100);
    expect(callPoints(0.27)).toBe(37);
  });
});

describe('overOutcome and settlement', () => {
  it('reads runs, wicket and boundary from the log', () => {
    const events = [...fullOver(1, 3, [0, 4, 0, 0, 1, 0]), ball(1, 4)];
    expect(overOutcome(events, 1, 3)).toMatchObject({ runs: 5, wicket: false, boundary: true, finished: true, legalBalls: 6 });
  });
  it('counts extras in runs, ignores them for legal balls, and sees wickets', () => {
    const events = [ball(1, 3, { runs: 2, bat: 0, legal: false }), ball(1, 3, { runs: 0, wicket: true })];
    const o = overOutcome(events, 1, 3);
    expect(o).toMatchObject({ runs: 2, legalBalls: 1, wicket: true, boundary: false, finished: false });
  });
  it('is unfinished until six legal balls, finished when the innings ends', () => {
    const part = [ball(1, 5), ball(1, 5)];
    expect(overOutcome(part, 1, 5).finished).toBe(false);
    expect(overOutcome([...part, end(1)], 1, 5).finished).toBe(true);
    expect(overOutcome(part, 1, 6).started).toBe(false);
  });
  it('does not count a run-up four from another innings or over', () => {
    const events = [ball(1, 3, { runs: 4 }), ball(2, 3, { runs: 6 })];
    expect(overOutcome(events, 1, 3).runs).toBe(4);
  });
  it('answers: run bands at the edges', () => {
    expect(answers({ runs: 5, wicket: false, boundary: false }).runs).toBe('low');
    expect(answers({ runs: 6, wicket: false, boundary: false }).runs).toBe('mid');
    expect(answers({ runs: 9, wicket: false, boundary: false }).runs).toBe('mid');
    expect(answers({ runs: 10, wicket: false, boundary: false }).runs).toBe('high');
  });
  it('pays the probability-based points only for correct calls', () => {
    const outcome = { runs: 7, wicket: false, boundary: true };
    const { verdicts, points } = settleCalls({ runs: 'mid', wicket: 'yes', boundary: 'yes' }, outcome, tinyProbs);
    expect(verdicts.map((v) => v.correct)).toEqual([true, false, true]);
    expect(points).toBe(callPoints(0.4) + callPoints(0.8)); // 25 + 13
    expect(verdicts[1].points).toBe(0);
    expect(verdicts[0].text).toMatch(/right/);
    expect(verdicts[1].text).toMatch(/wrong, no wicket/);
  });
  it('skips categories the player did not call', () => {
    const { verdicts, points } = settleCalls({ wicket: 'no' }, { runs: 3, wicket: false, boundary: false }, tinyProbs);
    expect(verdicts).toHaveLength(1);
    expect(points).toBe(callPoints(0.75));
  });
});

describe('window engine', () => {
  it('opens a window for the next over when an over ends', () => {
    seq = 0;
    const events = [...fullOver(1, 0)];
    const s = callReducer(createCallState(), input(events));
    expect(s.window).toMatchObject({ innings: 1, over: 1, seconds: WINDOW_SECONDS, openedAt: 1000, calls: {} });
  });
  it('does not open mid-over, at the innings end or after the last over', () => {
    seq = 0;
    expect(callReducer(createCallState(), input([ball(1, 0), ball(1, 0)])).window).toBeNull();
    const ending = [...fullOver(1, 5), end(1)];
    expect(callReducer(createCallState(), input(ending)).window).toBeNull();
    const last = fullOver(1, 19);
    expect(callReducer(createCallState(), input(last)).window).toBeNull();
  });
  it('opens no window and sets a prompt while a duel is in progress', () => {
    seq = 0;
    const s = callReducer(createCallState(), input(fullOver(1, 0), { blocked: true }));
    expect(s.window).toBeNull();
    expect(s.skipped).toMatchObject({ over: 1 });
  });
  it('lets calls change, then locks them when the over starts', () => {
    seq = 0;
    const o1 = fullOver(1, 0);
    let s = callReducer(createCallState(), input(o1));
    s = callReducer(s, { type: 'choose', category: 'runs', choice: 'mid' });
    s = callReducer(s, { type: 'choose', category: 'runs', choice: 'high' }); // changed mind
    s = callReducer(s, { type: 'choose', category: 'wicket', choice: 'yes' });
    expect(s.window.calls).toEqual({ runs: 'high', wicket: 'yes' });
    s = callReducer(s, { type: 'choose', category: 'wicket', choice: 'yes' }); // tap again clears
    expect(s.window.calls).toEqual({ runs: 'high' });
    s = callReducer(s, input([...o1, ball(1, 1)]));
    expect(s.window).toBeNull();
    expect(s.pending).toHaveLength(1);
    const locked = s.pending[0];
    s = callReducer(s, { type: 'choose', category: 'runs', choice: 'low' }); // too late
    expect(s.pending[0]).toBe(locked);
  });
  it('locks when the countdown expires, and an empty window leaves nothing pending', () => {
    seq = 0;
    let s = callReducer(createCallState(), input(fullOver(1, 0)));
    s = callReducer(s, { type: 'expire' });
    expect(s.window).toBeNull();
    expect(s.pending).toHaveLength(0);
    s = callReducer(createCallState(), input(fullOver(1, 0)));
    s = callReducer(s, { type: 'choose', category: 'boundary', choice: 'yes' });
    s = callReducer(s, { type: 'expire' });
    expect(s.pending).toHaveLength(1);
  });
  it('settles automatically when the called over finishes and keeps total and history', () => {
    seq = 0;
    const events = [...fullOver(1, 0)];
    let s = callReducer(createCallState(), input(events));
    s = callReducer(s, { type: 'choose', category: 'runs', choice: 'mid' });
    s = callReducer(s, { type: 'choose', category: 'boundary', choice: 'yes' });
    const over1 = fullOver(1, 1, [1, 1, 4, 0, 2, 0]); // 8 runs, a four
    for (const b of over1) events.push(b);
    s = callReducer(s, input(events));
    expect(s.pending).toHaveLength(0);
    expect(s.total).toBe(callPoints(0.4) + callPoints(0.8));
    expect(s.history).toHaveLength(1);
    expect(s.history[0]).toMatchObject({ over: 1, runs: 8, points: s.total });
    expect(s.history[0].verdicts).toHaveLength(2);
    // the finished over 1 also opened the window for over 2
    expect(s.window).toMatchObject({ over: 2 });
  });
  it('settles at the innings end for a short last over, and is idempotent', () => {
    seq = 0;
    const events = [...fullOver(1, 0)];
    let s = callReducer(createCallState(), input(events));
    s = callReducer(s, { type: 'choose', category: 'wicket', choice: 'yes' });
    events.push(ball(1, 1, { wicket: true }), end(1));
    s = callReducer(s, input(events));
    expect(s.history[0].verdicts[0].correct).toBe(true);
    const again = callReducer(s, input(events));
    expect(again.total).toBe(s.total);
    expect(again.history).toHaveLength(1);
  });
  it('keeps only recent calls', () => {
    seq = 0;
    const events = [];
    let s = createCallState();
    for (let o = 0; o < 12; o++) {
      events.push(...fullOver(1, o));
      s = callReducer(s, input(events));
      s = callReducer(s, { type: 'choose', category: 'wicket', choice: 'no' });
    }
    expect(s.history.length).toBeLessThanOrEqual(8);
  });
});

describe('lock action', () => {
  it('"Lock my calls" locks like the countdown does', () => {
    seq = 0;
    let s = callReducer(createCallState(), input(fullOver(1, 0)));
    s = callReducer(s, { type: 'choose', category: 'runs', choice: 'low' });
    const locked = callReducer(s, { type: 'lock' });
    expect(locked.window).toBeNull();
    expect(locked.pending).toEqual(callReducer(s, { type: 'expire' }).pending);
    expect(locked.pending[0].calls).toEqual({ runs: 'low' });
  });
  it('closes quietly when nothing was called', () => {
    seq = 0;
    let s = callReducer(createCallState(), input(fullOver(1, 0)));
    s = callReducer(s, { type: 'lock' });
    expect(s.window).toBeNull();
    expect(s.pending).toEqual([]);
    expect(s.history).toEqual([]);
  });
  it('locking with no window changes nothing', () => {
    const s = createCallState();
    expect(callReducer(s, { type: 'lock' })).toBe(s);
  });
});

describe('display helpers', () => {
  it('callSummary lists each call with its chance and potential points', () => {
    const rows = callSummary({ runs: 'mid', boundary: 'no' }, tinyProbs);
    expect(rows.map((r) => r.category)).toEqual(['runs', 'boundary']);
    expect(rows[0]).toMatchObject({ label: '6 to 9', points: callPoints(0.4) });
    expect(rows[1]).toMatchObject({ label: 'No boundary', points: callPoints(0.2) });
    expect(callSummary({}, tinyProbs)).toEqual([]);
  });
  it('verdictView marks each call won or lost with a total, and flags any win', () => {
    seq = 0;
    const events = [...fullOver(1, 0)];
    let s = callReducer(createCallState(), input(events));
    s = callReducer(s, { type: 'choose', category: 'wicket', choice: 'yes' });
    s = callReducer(s, { type: 'choose', category: 'boundary', choice: 'yes' });
    events.push(...fullOver(1, 1, [4, 0, 0, 0, 0, 0]));
    s = callReducer(s, input(events));
    const v = verdictView(s.history[0]);
    expect(v.title).toBe('Over 2 calls');
    expect(v.rows.map((r) => r.won)).toEqual([false, true]);
    expect(v.total).toBe(callPoints(0.8));
    expect(v.anyWon).toBe(true);
    const lost = verdictView({ ...s.history[0], verdicts: [s.history[0].verdicts[0]], points: 0 });
    expect(lost.anyWon).toBe(false);
  });
  it('never uses the word bet in any option or title', () => {
    const words = JSON.stringify(callSummary({ runs: 'low', wicket: 'yes', boundary: 'yes' }, tinyProbs));
    expect(words.toLowerCase()).not.toMatch(/bet/);
  });
});

describe('room calls', () => {
  it('tallies how many players got each question right, counting only those who called it', () => {
    const outcome = { runs: 7, wicket: true, boundary: false };
    const t = tallyCalls(
      {
        a: { runs: 'mid', wicket: 'yes', boundary: 'yes' },
        b: { runs: 'low', wicket: 'yes' },
        c: { boundary: 'no' },
        d: {},
      },
      outcome,
    );
    expect(t.runs).toEqual({ right: 1, total: 2 });
    expect(t.wicket).toEqual({ right: 2, total: 2 });
    expect(t.boundary).toEqual({ right: 1, total: 2 });
  });
  it('puts the crowd on each verdict row', () => {
    seq = 0;
    const events = [...fullOver(1, 0)];
    let s = callReducer(createCallState(), input(events));
    s = callReducer(s, { type: 'choose', category: 'wicket', choice: 'no' });
    events.push(...fullOver(1, 1));
    s = callReducer(s, input(events));
    const crowd = tallyCalls({ me: { wicket: 'no' }, x: { wicket: 'yes' } }, { runs: 6, wicket: false, boundary: true });
    const v = verdictView(s.history[0], crowd);
    expect(v.rows[0].crowd).toEqual({ right: 1, total: 2 });
    expect(verdictView(s.history[0]).rows[0].crowd).toBeNull();
  });
  it('opens no window for a moment that is already past (joining late)', () => {
    seq = 0;
    const s = callReducer(createCallState(), input(fullOver(1, 0), { fresh: false }));
    expect(s.window).toBeNull();
    expect(s.skipped).toBeNull();
  });
});
