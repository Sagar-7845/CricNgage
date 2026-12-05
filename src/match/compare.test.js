import { describe, expect, it } from 'vitest';
import { createMatch, playBall } from '../game/duel.js';
import { momentCopy } from '../components/room/moments.js';
import { compareContest } from './compare.js';

/** A finished duel where `first` bats first; picks are [batter, bowler] pairs per ball. */
function duel(first, firstInnings, secondInnings) {
  let m = createMatch(first);
  for (const [batterPick, bowlerPick] of [...firstInnings, ...secondInnings]) {
    if (m.status === 'complete') break;
    m = playBall(m, { batterPick, bowlerPick }).match;
  }
  return m;
}

const real = (runs, balls, dismissed = false) => ({ bowler: 'JJ Bumrah', batter: 'SV Samson', runs, balls, dismissed, dismissal: dismissed ? 'caught' : null });

describe('compareContest', () => {
  it("uses the player's innings when they played the batter", () => {
    const m = duel('player', [[4, 1], [6, 2], [2, 2]], [[1, 3], [5, 5]]); // player 10 off 3, out
    const c = compareContest({ duelMatch: m, playerSide: 'batter', real: real(3, 6), finished: true });
    expect(c.duel).toEqual({ runs: 10, balls: 3, out: true });
    expect(c.lines).toContain('Your Samson scored faster than the real one.');
    expect(c.lines).toContain('Bumrah got Samson in your duel; in the real match Samson survived.');
  });

  it("uses the AI's innings when the player bowled as the bowler", () => {
    const m = duel('ai', [[1, 2], [3, 3]], [[2, 5], [4, 4]]); // ai (Samson) 1 off 2, out
    const c = compareContest({ duelMatch: m, playerSide: 'bowler', real: real(12, 5, true), finished: true });
    expect(c.duel).toEqual({ runs: 1, balls: 2, out: true });
    expect(c.lines).toEqual(['The real Samson scored faster than yours.', 'Bumrah got Samson in both.']);
  });

  it('says "so far" while the real contest is still going', () => {
    const m = duel('player', [[1, 2], [1, 2], [1, 2], [1, 2], [1, 2], [1, 2]], [[6, 5], [6, 5]]);
    const c = compareContest({ duelMatch: m, playerSide: 'batter', real: real(1, 1), finished: false });
    expect(c.lines).toContain('Samson survived Bumrah in both so far.');
  });

  it('handles a contest with no balls yet', () => {
    const m = duel('player', [[2, 2]], [[1, 2]]);
    const c = compareContest({ duelMatch: m, playerSide: 'batter', real: real(0, 0), finished: false });
    expect(c.lines[0]).toMatch(/has not bowled a legal ball/);
  });
});

describe('momentCopy', () => {
  it('builds the matchup card from data names', () => {
    const copy = momentCopy({ type: 'matchup', bowler: 'JJ Bumrah', batter: 'SV Samson', label: '0.1', reasons: [{ kind: 'nemesis', before: 2, inMatch: 0 }] });
    expect(copy.title).toBe('Bumrah vs Samson is on.');
    expect(copy.action).toBe('Play it');
    expect(copy.lines).toEqual(['Bumrah has dismissed Samson twice in earlier IPL matches.']);
  });

  it('describes quiet spells and the innings break', () => {
    expect(momentCopy({ type: 'quiet', label: '12.6', runs: 9, balls: 12 }).title).toBe('9 runs off the last 12 balls.');
    expect(momentCopy({ type: 'innings-break', battingTeam: 'Chennai Super Kings', runs: 207, wickets: 6, target: 208 }).lines[0]).toMatch(/Target 208/);
  });
});
