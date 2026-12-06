import { describe, expect, it } from 'vitest';
import matchJson from '../data/ipl-1529276.json';
import history from '../data/ipl-1529276-head-to-head.json';
import { createMatch, playBall } from '../game/duel.js';
import { parseCricsheet } from './cricsheet.js';
import { batterSide, overInnings, realOver, roleFor, settleOver } from './over.js';
import { createTriggerState, stepTriggers } from './triggers.js';

const { events } = parseCricsheet(matchJson);
const moments = stepTriggers(createTriggerState(), events, history).fired.filter((f) => f.type === 'matchup');

// ---------- synthetic over ----------
let seq = 0;
const ball = (bowler, batter, runs = 0, o = {}) => ({
  seq: seq++, type: 'ball', innings: 1, over: o.over ?? 3, label: '3.1', bowler, batter, nonStriker: 'P',
  runs: { batter: o.extras ? 0 : runs, extras: o.extras ? runs : 0, total: runs },
  extras: o.extras ?? {}, legal: !(o.extras?.wides || o.extras?.noballs),
  wickets: o.out ? [{ playerOut: batter, kind: o.out, bowlerCredit: true, fielders: [] }] : [],
});
const start = () => ({ seq: seq++, type: 'innings-start', innings: 1, battingTeam: 'Bats FC', bowlingTeam: 'Bowls FC', target: null });
const moment = (log, i, extra = {}) => ({ seq: log[i].seq, innings: 1, over: 3, bowler: 'B', batter: 'X', battingTeam: 'Bats FC', bowlingTeam: 'Bowls FC', ballsRemaining: 6, ...extra });

describe('role assignment', () => {
  const m = { battingTeam: 'Chennai Super Kings', bowlingTeam: 'Mumbai Indians' };

  it('bowls as the real bowler when the supported team is bowling', () => {
    expect(roleFor('Mumbai Indians', m)).toBe('bowler');
  });

  it('bats as the real batter when the supported team is batting', () => {
    expect(roleFor('Chennai Super Kings', m)).toBe('batter');
  });

  it('follows reality for every matchup moment in the real match', () => {
    expect(moments.length).toBeGreaterThan(5);
    for (const mo of moments) {
      expect(roleFor(mo.bowlingTeam, mo)).toBe('bowler');
      expect(roleFor(mo.battingTeam, mo)).toBe('batter');
      expect(mo.bowlingTeam).not.toBe(mo.battingTeam);
    }
    // Bumrah (Mumbai) bowling to Samson (Chennai): a Mumbai fan bowls, a Chennai fan bats.
    const first = moments[0];
    expect(first).toMatchObject({ bowler: 'JJ Bumrah', batter: 'SV Samson', bowlingTeam: 'Mumbai Indians' });
    expect(roleFor('Mumbai Indians', first)).toBe('bowler');
    expect(roleFor('Chennai Super Kings', first)).toBe('batter');
  });

  it('maps the role to the duel side that bats', () => {
    expect(batterSide('batter')).toBe('player');
    expect(batterSide('bowler')).toBe('ai');
  });

  it('sizes the duel from the balls left in the real over', () => {
    expect(moments.map((mo) => mo.ballsRemaining).every((n) => n >= 1 && n <= 6)).toBe(true);
    const mid = moments.find((mo) => mo.label === '6.3'); // Ghazanfar to Samson, mid-over
    expect(mid.ballsRemaining).toBe(4);
    expect(moments.find((mo) => mo.label === '5.6').ballsRemaining).toBe(1);
  });
});

describe('realOver', () => {
  it('sums the real batter\'s runs off that bowler to the end of the over', () => {
    seq = 0;
    const log = [start(), ball('B', 'X', 4), ball('B', 'X', 1, { extras: { wides: 1 } }), ball('B', 'Y', 6), ball('B', 'X', 2), ball('B', 'X', 0), ball('B', 'X', 1), ball('C', 'X', 6, { over: 4 })];
    const r = realOver(log, moment(log, 1, { ballsRemaining: 6 }));
    expect(r.runs).toBe(7); // 4 + 0 (wide) + 2 + 0 + 1; Y's six is not X's
    expect(r.ballsFaced).toBe(4);
    expect(r.finished).toBe(true); // the next ball is in over 4
    expect(r.out).toBe(false);
  });

  it('is not finished while the over is still being bowled', () => {
    seq = 0;
    const log = [start(), ball('B', 'X', 4), ball('B', 'X', 2), ball('B', 'X', 0)];
    const r = realOver(log, moment(log, 1));
    expect(r).toMatchObject({ finished: false, legalBalls: 3, runs: 6 });
  });

  it('finishes once the remaining legal balls are bowled', () => {
    seq = 0;
    const log = [start(), ...Array.from({ length: 4 }, () => ball('B', 'X', 1))];
    expect(realOver(log, moment(log, 1, { ballsRemaining: 4 })).finished).toBe(true);
    expect(realOver(log.slice(0, 4), moment(log, 1, { ballsRemaining: 4 })).finished).toBe(false);
  });

  it('records a dismissal and finishes when the innings ends', () => {
    seq = 0;
    const log = [start(), ball('B', 'X', 3), ball('B', 'X', 0, { out: 'caught' }), { seq: seq++, type: 'innings-end', innings: 1 }];
    const r = realOver(log, moment(log, 1));
    expect(r).toMatchObject({ runs: 3, out: true, dismissal: 'caught', finished: true });
  });

  it('works on the real match: Bumrah to Samson, first over', () => {
    const first = moments[0];
    const part = realOver(events.slice(0, first.seq + 3), first);
    expect(part).toMatchObject({ finished: false, expectedBalls: 6 });
    const full = realOver(events, first);
    expect(full.finished).toBe(true);
    expect(full.legalBalls).toBe(6);
    expect(full.overRuns).toBeGreaterThanOrEqual(full.runs);
  });
});

describe('settleOver', () => {
  describe('as the bowler', () => {
    it('wins by taking a wicket, whatever the real batter scored', () => {
      expect(settleOver('bowler', { runs: 20, out: true }, { runs: 2 })).toEqual({ result: 'win', reason: 'wicket' });
    });
    it('wins by conceding fewer runs than the real batter', () => {
      expect(settleOver('bowler', { runs: 5, out: false }, { runs: 6 })).toEqual({ result: 'win', reason: 'fewer-runs' });
    });
    it('is level on equal runs without a wicket', () => {
      expect(settleOver('bowler', { runs: 6, out: false }, { runs: 6 }).result).toBe('level');
    });
    it('loses by conceding more', () => {
      expect(settleOver('bowler', { runs: 7, out: false }, { runs: 6 })).toEqual({ result: 'loss', reason: 'more-runs' });
    });
  });

  describe('as the batter', () => {
    it('wins by scoring more than the real batter without getting out', () => {
      expect(settleOver('batter', { runs: 9, out: false }, { runs: 8 })).toEqual({ result: 'win', reason: 'more-runs' });
    });
    it('loses if out, even after outscoring the real batter', () => {
      expect(settleOver('batter', { runs: 15, out: true }, { runs: 4 })).toEqual({ result: 'loss', reason: 'out' });
    });
    it('is level on equal runs, and loses on fewer', () => {
      expect(settleOver('batter', { runs: 8, out: false }, { runs: 8 }).result).toBe('level');
      expect(settleOver('batter', { runs: 7, out: false }, { runs: 8 }).result).toBe('loss');
    });
  });

  it('settles a real played over end to end', () => {
    let m = createMatch('player', { format: 'over', balls: 3 });
    for (const [b, w] of [[4, 1], [6, 2], [3, 5]]) m = playBall(m, { batterPick: b, bowlerPick: w }).match;
    expect(m.status).toBe('complete');
    expect(overInnings(m)).toMatchObject({ runs: 13, out: false });
    expect(settleOver('batter', overInnings(m), { runs: 12 }).result).toBe('win');
  });
});
