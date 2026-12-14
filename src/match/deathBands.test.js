import { describe, expect, it } from 'vitest';
import { RUN_BANDS, settleCalls } from './overCall.js';

const probs = { runs: Object.fromEntries(RUN_BANDS.death.map((o) => [o.id, 0.25])) };

describe('death-over run calls', () => {
  it('are graded against the death-over bands', () => {
    const outcome = { runs: 16, wicket: false, boundary: true };
    expect(settleCalls({ runs: 'b15' }, outcome, probs, 'death')).toMatchObject({ points: 40, verdicts: [{ correct: true }] });
    expect(settleCalls({ runs: 'b10' }, outcome, probs, 'death')).toMatchObject({ points: 0, verdicts: [{ correct: false }] });
  });
});
