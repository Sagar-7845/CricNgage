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
  const { exploitWeight, final, blocked } = b.batting;
  const blockedNote = blocked ? ` ${blocked} was off limits after three in a row.` : '';
  return `Read you as most likely to bowl ${b.prediction} (${pct(b.distribution[b.prediction - 1])}). It batted from a ${pct(1 - exploitWeight)} safe, ${pct(exploitWeight)} exploit mix and drew ${b.pick} (a ${pct(final[b.pick - 1])} chance).${blockedNote} ${driver} drove the read.`;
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
          {PREDICTORS.filter((p) => p.id in weights).map((p) => {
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
          {brain.batting && <BattingMix batting={brain.batting} pick={brain.pick} />}
          <p className="brain__decision">{decisionText(brain)}</p>
          {brain.pattern && <p className="brain__legend">Pattern spotted: {describePattern(brain.pattern)}.</p>}
        </section>
      )}
    </div>
  );
}

/** Safe versus exploit split, and the resulting chance of batting each number. */
function BattingMix({ batting, pick }) {
  const exploit = batting.exploitWeight;
  return (
    <div className="mix">
      <h3 className="brain__h">Batting mix</h3>
      <div className="mix__bar" aria-hidden="true">
        <span className="mix__safe" style={{ width: pct(1 - exploit) }} />
        <span className="mix__exploit" style={{ width: pct(exploit) }} />
      </div>
      <p className="mix__legend">
        <span>
          <span className="mix__key mix__key--safe" aria-hidden="true" />
          Safe {pct(1 - exploit)}
        </span>
        <span>
          Exploit {pct(exploit)}
          <span className="mix__key mix__key--exploit" aria-hidden="true" />
        </span>
      </p>
      <p className="brain__legend">
        Safe bats n with chance in proportion to 1/n. Exploit chases expected runs. The stronger its read, the
        more it exploits.
      </p>
      <ol className="odds" aria-label="Chance it batted each number">
        {batting.final.map((p, i) => (
          <li
            key={i}
            className={`odds__cell${i + 1 === pick ? ' odds__cell--pick' : ''}${i + 1 === batting.blocked ? ' odds__cell--blocked' : ''}`}
          >
            <span className="odds__num">{i + 1}</span>
            <span className="odds__pct">{i + 1 === batting.blocked ? 'Off' : pct(p)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
