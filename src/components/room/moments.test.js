import { describe, expect, it } from 'vitest';
import { momentCopy } from './moments.js';

const matchup = {
  type: 'matchup', bowler: 'JJ Bumrah', batter: 'SV Samson', label: '0.1', ballsRemaining: 6,
  battingTeam: 'Chennai Super Kings', bowlingTeam: 'Mumbai Indians',
  reasons: [{ kind: 'nemesis', before: 2, inMatch: 0 }],
};

describe('momentCopy', () => {
  it('builds the matchup card from data names, offering Play the over', () => {
    const copy = momentCopy(matchup);
    expect(copy.title).toBe('Bumrah vs Samson is on.');
    expect(copy.action).toBe('Play the over');
    expect(copy.lines).toEqual(['Bumrah has dismissed Samson twice in earlier IPL matches.']);
  });

  it('tells the user which role their team gives them', () => {
    expect(momentCopy(matchup, { team: 'Mumbai Indians' }).lines.at(-1)).toBe('Mumbai Indians are bowling: you bowl as Bumrah for the last 6 balls of the over.');
    expect(momentCopy({ ...matchup, ballsRemaining: 1 }, { team: 'Chennai Super Kings' }).lines.at(-1)).toBe('Chennai Super Kings are batting: you bat as Samson for the next 1 ball of the over.');
  });

  it('offers the friendly duel at quiet spells and the innings break', () => {
    const quiet = momentCopy({ type: 'quiet', label: '12.6', runs: 9, balls: 12 });
    expect(quiet.title).toBe('9 runs off the last 12 balls.');
    expect(quiet.action).toBe('Friendly duel');
    const brk = momentCopy({ type: 'innings-break', battingTeam: 'Chennai Super Kings', runs: 207, wickets: 6, target: 208 });
    expect(brk.lines[0]).toMatch(/Target 208/);
    expect(brk.action).toBe('Friendly duel');
  });
});
