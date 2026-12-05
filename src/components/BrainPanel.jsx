import { PREDICTORS } from '../game/predictors.js';

const BY_ID = Object.fromEntries(PREDICTORS.map((p) => [p.id, p]));
const pct = (x) => `${Math.round(x * 100)}%`;

function describePattern(p) {
  if (!p) return null;
  if (p.kind === 'repeat') return `a repeat of ${p.next}`;
  if (p.kind === 'step') return `a step of ${p.step > 0 ? '+' : ''}${p.step}, heading for ${p.next}`;
  return `a ${p.period}-number cycle, ${p.next} due next`;
}

function decisionText(b) {
  if (b.wildcard) return `Wildcard: it played a random ${b.pick} to stay unpredictable.`;
  const driver = BY_ID[b.driver].name;
  if (b.aiRole === 'bowl') {
    return `Bowled ${b.pick}, the number it rated most likely for you (${pct(b.distribution[b.pick - 1])}). ${driver} drove it.`;
  }
  return `Expected you to bowl ${b.prediction}, so it batted ${b.pick} for the best expected runs (${b.expectedRuns[b.pick - 1].toFixed(1)}). ${driver} drove the read.`;
}

/** What the AI was thinking: predictor weights, the blended read and what drove the decision. */
export function BrainPanel({ brain, currentWeights, pending }) {
  const weights = brain && !pending ? brain.weights : currentWeights;
  const show = brain && !pending;
  // Scale bars against at least 40% so a near-uniform read looks near-uniform, not maxed out.
  const maxP = show ? Math.max(0.4, ...brain.distribution) : 1;

  return (
    <div className="brain">
      {pending && <p className="brain__note">Thinking. Its read on this ball shows after the reveal.</p>}
      {!brain && !pending && (
        <p className="brain__note">No decisions yet. Play a ball and its workings show here.</p>
      )}

      <section aria-labelledby="brain-w">
        <h3 id="brain-w" className="brain__h">Predictor weights</h3>
        <ul className="weights">
          {PREDICTORS.map((p) => {
            const w = weights[p.id];
            const driver = show && brain.driver === p.id;
            return (
              <li key={p.id} className={`weight${driver ? ' weight--driver' : ''}`}>
                <div className="weight__top">
                  <span className="weight__name">{p.name}</span>
                  {driver && <span className="tape-tag tape-tag--s">Drove it</span>}
                  <span className="weight__pct">{pct(w)}</span>
                </div>
                <span className="weight__about">{p.about}</span>
                <span className="bar" aria-hidden="true">
                  <span className="bar__fill" style={{ width: pct(w) }} />
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {show && (
        <section aria-labelledby="brain-d">
          <h3 id="brain-d" className="brain__h">
            Its read on you, last ball you {brain.playerRole === 'bat' ? 'batted' : 'bowled'}
          </h3>
          <ol className="dist">
            {brain.distribution.map((p, i) => {
              const n = i + 1;
              const predicted = n === brain.prediction;
              const played = n === brain.pick;
              return (
                <li
                  key={n}
                  className={`dist__col${predicted ? ' dist__col--read' : ''}`}
                  aria-label={`${n}: ${pct(p)}${predicted ? ', its read' : ''}${played ? ', the AI played this' : ''}`}
                >
                  <span className="dist__pct">{pct(p)}</span>
                  <span className="dist__track">
                    <span className="dist__fill" style={{ height: `${(p / maxP) * 100}%` }} />
                  </span>
                  <span className="dist__num">{n}</span>
                  {brain.expectedRuns && <span className="dist__xr">{brain.expectedRuns[i].toFixed(1)}</span>}
                  <span className="dist__mark">{played ? 'AI' : ''}</span>
                </li>
              );
            })}
          </ol>
          {brain.expectedRuns && (
            <p className="brain__legend">Bottom row: expected runs for the AI batting that number.</p>
          )}
          <p className="brain__decision">{decisionText(brain)}</p>
          {brain.pattern && <p className="brain__legend">Pattern spotted: {describePattern(brain.pattern)}.</p>}
        </section>
      )}
    </div>
  );
}
