import { describe, expect, it } from 'vitest';
import { COUNTDOWN_SECONDS, createDuel, duelReducer } from './flow.js';

const start = (aiPick, prediction = 1, fallbackPick = 1) => ({
  type: 'start-ball',
  aiPlan: { pick: aiPick, prediction, confidence: 0.4 },
  fallbackPick,
});

const runCountdown = (state) => {
  for (let i = 0; i < COUNTDOWN_SECONDS; i++) state = duelReducer(state, { type: 'tick' });
  return state;
};

describe('duelReducer', () => {
  it('counts down and reveals the ball', () => {
    let s = createDuel({ firstBatter: 'player' });
    s = duelReducer(s, start(2, 5));
    expect(s.phase).toBe('countdown');
    s = duelReducer(s, { type: 'pick', pick: 5 });
    s = duelReducer(s, { type: 'tick' });
    expect(s.count).toBe(COUNTDOWN_SECONDS - 1);
    s = runCountdown(s);
    expect(s.phase).toBe('reveal');
    expect(s.lastBall).toMatchObject({ playerPick: 5, aiPick: 2, runs: 5, out: false, playerRole: 'bat' });
    expect(s.reads).toEqual([
      { prediction: 5, confidence: 0.4, actual: 5, correct: true, playerRole: 'bat' },
    ]);
    expect(s.model.bat.history).toEqual([5]);
  });

  it('lets the player change their pick until the countdown ends', () => {
    let s = createDuel({ firstBatter: 'player' });
    s = duelReducer(s, start(1));
    s = duelReducer(s, { type: 'pick', pick: 3 });
    s = duelReducer(s, { type: 'pick', pick: 6 });
    s = runCountdown(s);
    expect(s.lastBall.playerPick).toBe(6);
  });

  it('ignores picks outside the countdown', () => {
    const s = createDuel({ firstBatter: 'player' });
    expect(duelReducer(s, { type: 'pick', pick: 3 })).toBe(s);
  });

  it('uses the fallback pick on a timeout and keeps it out of the model', () => {
    let s = createDuel({ firstBatter: 'ai' });
    s = duelReducer(s, start(4, 2, 6));
    s = runCountdown(s);
    expect(s.lastBall).toMatchObject({ timedOut: true, playerPick: 6, batter: 'ai', runs: 4 });
    expect(s.reads).toEqual([]);
    expect(s.model.bowl.history).toEqual([]);
    expect(s.model.bowl.lastAiPick).toBe(4);
  });

  it('stops accepting balls when the match is complete', () => {
    let s = createDuel({ firstBatter: 'player' });
    s = runCountdown(duelReducer(duelReducer(s, start(3)), { type: 'pick', pick: 3 })); // player out for 0
    expect(s.lastBall.inningsEnded).toBe(true);
    s = runCountdown(duelReducer(duelReducer(s, start(2)), { type: 'pick', pick: 5 })); // ai chases 1 with 2
    expect(s.match.status).toBe('complete');
    expect(duelReducer(s, start(1))).toBe(s);
  });
});
