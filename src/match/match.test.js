import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import matchJson from '../data/ipl-1529276.json';
import history from '../data/ipl-1529276-head-to-head.json';
import { parseCricsheet, shortName } from './cricsheet.js';
import { BALL_SECONDS_AT_1X, createReplayFeed } from './feed.js';
import { ballOutcome, contestFinished, contestSummary, playerStats, scoreboard } from './stats.js';
import { createTriggerState, isQuietAt, matchupAt, stepTriggers } from './triggers.js';

const parsed = parseCricsheet(matchJson);
const { info, events } = parsed;
const balls = events.filter((e) => e.type === 'ball');

// ---------- tiny synthetic logs ----------
let seq = 0;
const inningsStart = (innings = 1, target = null) => ({ seq: seq++, type: 'innings-start', innings, battingTeam: 'A', bowlingTeam: 'B', target });
const ball = (bowler, batter, total = 0, opts = {}) => ({
  seq: seq++, type: 'ball', innings: opts.innings ?? 1, over: 0, label: opts.label ?? '0.1',
  bowler, batter, nonStriker: opts.nonStriker ?? 'Partner',
  runs: { batter: opts.extras ? 0 : total, extras: opts.extras ? total : 0, total },
  extras: opts.extras ?? {}, legal: !(opts.extras?.wides || opts.extras?.noballs),
  wickets: opts.out ? [{ playerOut: batter, kind: opts.out, bowlerCredit: opts.out !== 'run out', fielders: [] }] : [],
});

describe('parseCricsheet on the real match', () => {
  it('reads the match info', () => {
    expect(info.teams).toEqual(['Chennai Super Kings', 'Mumbai Indians']);
    expect(info.date).toBe('2026-04-23');
    expect(info.result).toBe('Chennai Super Kings won by 103 runs');
  });

  it('produces an ordered, frozen event log with innings markers', () => {
    expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => i));
    expect(events[0]).toMatchObject({ type: 'innings-start', innings: 1, battingTeam: 'Chennai Super Kings', target: null });
    expect(events.at(-1).type).toBe('match-end');
    expect(Object.isFrozen(events)).toBe(true);
    expect(Object.isFrozen(events[10])).toBe(true);
    expect(events.filter((e) => e.type === 'innings-start')).toHaveLength(2);
  });

  it('matches the real innings totals', () => {
    const ends = events.filter((e) => e.type === 'innings-end');
    expect(ends[0]).toMatchObject({ battingTeam: 'Chennai Super Kings', runs: 207, wickets: 6, legalBalls: 120 });
    expect(ends[1]).toMatchObject({ battingTeam: 'Mumbai Indians', runs: 104, wickets: 10, legalBalls: 114 });
    expect(events.find((e) => e.type === 'innings-start' && e.innings === 2).target).toEqual({ runs: 208, overs: 20 });
  });

  it('labels balls by over, repeating the label for wides and no-balls', () => {
    expect(balls[0]).toMatchObject({ label: '0.1', bowler: 'JJ Bumrah', batter: 'SV Samson', legal: true });
    const extra = balls.find((b) => !b.legal);
    const next = balls[balls.indexOf(extra) + 1];
    if (next.over === extra.over) expect(next.label).toBe(extra.label);
  });

  it('rejects files that are not Cricsheet matches', () => {
    expect(() => parseCricsheet({ foo: 1 })).toThrow();
  });
});

describe('shortName', () => {
  it('drops leading initials only', () => {
    expect(shortName('JJ Bumrah')).toBe('Bumrah');
    expect(shortName('AB de Villiers')).toBe('de Villiers');
    expect(shortName('Noor Ahmad')).toBe('Noor Ahmad');
    expect(shortName('Rashid Khan')).toBe('Rashid Khan');
  });
});

describe('stats', () => {
  it('builds the live scoreboard at any point', () => {
    expect(scoreboard([], info).started).toBe(false);
    const first = scoreboard(events.slice(0, events.findIndex((e) => e.type === 'innings-end') + 1), info);
    expect(first).toMatchObject({ innings: 1, runs: 207, wickets: 6, overs: '20.0', inningsEnded: true, target: null, requiredRate: null });
    expect(first.runRate).toBeCloseTo(10.35);

    const chaseStart = events.findIndex((e) => e.type === 'innings-start' && e.innings === 2);
    const sixBallsIn = events.slice(0, chaseStart + 1 + balls.filter((b) => b.innings === 2).slice(0, 6).length);
    const sb = scoreboard(sixBallsIn, info);
    expect(sb).toMatchObject({ innings: 2, battingTeam: 'Mumbai Indians', target: 208 });
    expect(sb.need).toBe(208 - sb.runs);
    expect(sb.requiredRate).toBeCloseTo((sb.need * 6) / sb.ballsLeft);
    expect(sb.batter.name).toBe(sixBallsIn.at(-1).batter);
    expect(sb.bowler.name).toBe(sixBallsIn.at(-1).bowler);
  });

  it('reports the final result once the match is over', () => {
    const sb = scoreboard(events, info);
    expect(sb.matchOver).toBe(true);
    expect(sb.result).toMatch(/103 runs/);
  });

  it('credits bowlers correctly', () => {
    seq = 0;
    const log = [inningsStart(), ball('B1', 'X', 4), ball('B1', 'X', 1, { extras: { legbyes: 1 } }), ball('B1', 'X', 0, { out: 'run out' }), ball('B1', 'Y', 0, { out: 'bowled' })];
    const { bowlers, batters, dismissals } = playerStats(log);
    expect(bowlers.get('B1')).toEqual({ runs: 4, legalBalls: 4, wickets: 1 });
    expect(batters.get('X')).toMatchObject({ runs: 4, balls: 3, out: true });
    expect(dismissals.get('B1|Y')).toBe(1);
    expect(dismissals.get('B1|X')).toBeUndefined();
  });

  it('summarises a bowler-batter contest', () => {
    seq = 0;
    const log = [inningsStart(), ball('B', 'X', 4), ball('B', 'X', 1, { extras: { wides: 1 } }), ball('B', 'X', 0), ball('C', 'X', 6), ball('B', 'X', 0, { out: 'caught' })];
    expect(contestSummary(log, 'B', 'X')).toMatchObject({ balls: 3, runs: 4, dots: 2, fours: 1, sixes: 0, dismissed: true, dismissal: 'caught' });
    expect(contestFinished(log, 'X', 1)).toBe(true);
    expect(contestFinished(log.slice(0, 3), 'X', 1)).toBe(false);
  });

  it('describes ball outcomes', () => {
    seq = 0;
    expect(ballOutcome(ball('B', 'X', 4))).toBe('4');
    expect(ballOutcome(ball('B', 'X', 1, { extras: { wides: 1 } }))).toBe('1wd');
    expect(ballOutcome(ball('B', 'X', 0, { out: 'bowled' }))).toBe('W');
  });
});

describe('replay feed', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('starts empty and paused', () => {
    const feed = createReplayFeed(parsed);
    expect(feed.getSnapshot().events).toEqual([]);
    expect(feed.getSnapshot().status).toMatchObject({ playing: false, speed: 1, position: 0, total: events.length });
  });

  it('opens the innings at once on play, then adds one ball per interval at 1x', () => {
    const feed = createReplayFeed(parsed);
    const listener = vi.fn();
    feed.subscribe(listener);
    feed.play();
    expect(feed.getSnapshot().events.map((e) => e.type)).toEqual(['innings-start']);
    vi.advanceTimersByTime(BALL_SECONDS_AT_1X * 1000 - 1);
    expect(feed.getSnapshot().events).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(feed.getSnapshot().events).toHaveLength(2);
    expect(feed.getSnapshot().events[1]).toBe(events[1]);
    expect(listener).toHaveBeenCalled();
  });

  it('is append-only: earlier snapshots are never changed', () => {
    const feed = createReplayFeed(parsed);
    feed.setSpeed(30);
    feed.play();
    vi.advanceTimersByTime(5000);
    const before = feed.getSnapshot().events;
    const copy = [...before];
    vi.advanceTimersByTime(5000);
    const after = feed.getSnapshot().events;
    expect(before).toEqual(copy);
    expect(after.length).toBeGreaterThan(before.length);
    expect(after.slice(0, before.length)).toEqual(before);
  });

  it('runs 10x and 30x faster, and stops while paused', () => {
    const feed = createReplayFeed(parsed);
    feed.setSpeed(10);
    feed.play();
    vi.advanceTimersByTime(BALL_SECONDS_AT_1X * 100 * 3); // three balls at 10x
    expect(feed.getSnapshot().events).toHaveLength(4);
    feed.pause();
    vi.advanceTimersByTime(600_000);
    expect(feed.getSnapshot().events).toHaveLength(4);
    feed.setSpeed(30);
    feed.play();
    vi.advanceTimersByTime((BALL_SECONDS_AT_1X * 1000) / 30);
    expect(feed.getSnapshot().events).toHaveLength(5);
    expect(feed.getSnapshot().status.speed).toBe(30);
  });

  it('ignores unsupported speeds', () => {
    const feed = createReplayFeed(parsed);
    feed.setSpeed(7);
    expect(feed.getSnapshot().status.speed).toBe(1);
  });

  it('delivers innings markers with the ball before them and finishes the match', () => {
    const feed = createReplayFeed(parsed);
    feed.setSpeed(30);
    feed.play();
    vi.advanceTimersByTime(balls.length * ((BALL_SECONDS_AT_1X * 1000) / 30) + 1);
    const snap = feed.getSnapshot();
    expect(snap.events).toEqual([...events]);
    expect(snap.status).toMatchObject({ finished: true, playing: false });
  });

  it('keeps the snapshot object stable between changes', () => {
    const feed = createReplayFeed(parsed);
    expect(feed.getSnapshot()).toBe(feed.getSnapshot());
  });
});

describe('matchup trigger', () => {
  it('fires when the leading wicket-taker bowls to the top scorer', () => {
    seq = 0;
    const log = [
      inningsStart(),
      ball('Ace', 'Opener', 0, { out: 'bowled' }),
      ball('Other', 'Star', 6), ball('Other', 'Star', 6), ball('Other', 'Star', 4),
      ball('Ace', 'Star', 1),
    ];
    const m = matchupAt(log, 5);
    expect(m).toMatchObject({ bowler: 'Ace', batter: 'Star', reasons: [{ kind: 'leaders', wickets: 1, runs: 16 }] });
  });

  it('does not fire for a top scorer under the minimum or with no wickets yet', () => {
    seq = 0;
    const log = [inningsStart(), ball('Other', 'Star', 6), ball('Ace', 'Star', 1)];
    expect(matchupAt(log, 2)).toBeNull();
  });

  it('fires when the bowler has dismissed the batter before', () => {
    seq = 0;
    const log = [inningsStart(), ball('Nem', 'Bat', 0)];
    expect(matchupAt(log, 1)).toBeNull();
    expect(matchupAt(log, 1, { dismissals: { 'Nem|Bat': 3 } })).toMatchObject({ reasons: [{ kind: 'nemesis', before: 3, inMatch: 0 }] });
  });

  it('only fires at the start of a contest, once per pairing per innings', () => {
    seq = 0;
    const h = { dismissals: { 'Nem|Bat': 1 } };
    const log = [inningsStart(), ball('Nem', 'Bat'), ball('Nem', 'Bat'), ball('Nem', 'Other'), ball('Nem', 'Bat')];
    expect(matchupAt(log, 2, h)).toBeNull();
    expect(matchupAt(log, 4, h)).not.toBeNull(); // a new spell of the same pairing
    const { fired } = stepTriggers(createTriggerState(), log, h);
    expect(fired.filter((f) => f.type === 'matchup')).toHaveLength(1);
  });

  it('finds Bumrah vs Samson on the first ball of the real match', () => {
    const { fired } = stepTriggers(createTriggerState(), events, history);
    const first = fired[0];
    expect(first).toMatchObject({ type: 'matchup', bowler: 'JJ Bumrah', batter: 'SV Samson', label: '0.1' });
    expect(first.reasons[0]).toMatchObject({ kind: 'nemesis', before: 2 });
    expect(fired.some((f) => f.type === 'matchup' && f.reasons.some((r) => r.kind === 'leaders'))).toBe(true);
  });
});

describe('low-action triggers', () => {
  const quietOver = (n, runs = 0) => Array.from({ length: n }, () => ball('B', 'X', runs));

  it('fires after 12 legal balls with fewer than 10 runs and no wicket', () => {
    seq = 0;
    const log = [inningsStart(), ...quietOver(11)];
    expect(isQuietAt(log, log.length - 1)).toBe(false);
    log.push(ball('B', 'X', 1));
    expect(isQuietAt(log, log.length - 1)).toBe(true);
  });

  it('does not fire with 10 or more runs or a wicket in the spell', () => {
    seq = 0;
    expect(isQuietAt([inningsStart(), ...quietOver(10), ball('B', 'X', 4), ball('B', 'X', 6)], 12)).toBe(false);
    seq = 0;
    expect(isQuietAt([inningsStart(), ...quietOver(11), ball('B', 'X', 0, { out: 'bowled' })], 12)).toBe(false);
  });

  it('ignores wides when counting the 12 balls but counts their runs', () => {
    seq = 0;
    const log = [inningsStart(), ...quietOver(11), ball('B', 'X', 5, { extras: { wides: 5 } })];
    expect(isQuietAt(log, 12)).toBe(false); // only 11 legal balls
    log.push(ball('B', 'X', 0));
    expect(isQuietAt(log, 13)).toBe(true); // 5 runs off 12 legal balls
  });

  it('fires once per lull, not on every quiet ball', () => {
    seq = 0;
    const log = [inningsStart(), ...quietOver(30)];
    const { fired } = stepTriggers(createTriggerState(), log);
    expect(fired.map((f) => f.label && f.type)).toEqual(['quiet', 'quiet']); // balls 12 and 24
  });

  it('fires at the innings break with the target', () => {
    const { fired } = stepTriggers(createTriggerState(), events, history);
    expect(fired.filter((f) => f.type === 'innings-break')).toEqual([
      expect.objectContaining({ battingTeam: 'Chennai Super Kings', runs: 207, target: 208 }),
    ]);
  });

  it('processes a growing log incrementally with the same result', () => {
    const all = stepTriggers(createTriggerState(), events, history).fired;
    let state = createTriggerState();
    const step = [];
    for (let n = 1; n <= events.length; n += 7) {
      const r = stepTriggers(state, events.slice(0, n), history);
      state = r.state;
      step.push(...r.fired);
    }
    step.push(...stepTriggers(state, events, history).fired);
    expect(step.map((f) => f.id)).toEqual(all.map((f) => f.id));
  });
});
