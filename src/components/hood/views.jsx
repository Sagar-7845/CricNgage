// The parts of the "Under the hood" page. Each only draws what it is given.
import { useState } from 'react';
import { LAB_ATTEMPTS, MAX_ATTEMPTS } from '../../ops/ops.js';

export function KeyForm({ onOpen, busy }) {
  const [key, setKey] = useState('');
  const submit = (e) => {
    e.preventDefault();
    if (key.trim()) onOpen(key.trim());
  };
  return (
    <form className="exp-card" onSubmit={submit}>
      <label className="hood__label" htmlFor="ops-key">Operations key</label>
      <input id="ops-key" className="hood__input" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} />
      <p className="exp-card__meta">Kept only in this page&apos;s memory. It is gone when you leave or reload.</p>
      <button type="submit" className="btn btn--primary btn--wide" disabled={busy || !key.trim()}>{busy ? 'Checking…' : 'Open'}</button>
    </form>
  );
}

function Stat({ label, value }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

export function Lab({ result, busy, onRun }) {
  const [attempts, setAttempts] = useState(LAB_ATTEMPTS);
  return (
    <section className="group" aria-labelledby="hood-lab-h">
      <h2 id="hood-lab-h" className="group__title">Concurrency lab</h2>
      <p className="exp-card__meta">Many buyers rush a pretend tier of 50 places, one place each, through the same booking function real buyers use. It runs inside the server, not from your phone, and never touches real places.</p>
      <div className="hood__run">
        <label className="hood__label" htmlFor="lab-n">Attempts</label>
        <input id="lab-n" className="hood__input hood__input--n" type="number" min="1" max={MAX_ATTEMPTS} inputMode="numeric" value={attempts} onChange={(e) => setAttempts(e.target.value)} />
        <button type="button" className="btn btn--primary" disabled={busy} onClick={() => onRun(attempts)}>{busy ? 'Running…' : 'Run'}</button>
      </div>
      <div aria-live="polite">
        {result && (
          <div className="exp-card">
            <dl className="hood__stats">
              <Stat label="Winners" value={result.winners} />
              <Stat label="Conflicts" value={result.conflicts} />
              <Stat label="Places left" value={result.places_left} />
              <Stat label="Time" value={`${result.milliseconds} ms`} />
            </dl>
            <p className="exp-card__meta">{result.attempts} attempts on {result.capacity} places. At most {result.at_once} were inside the database at the same moment (one per connection).</p>
            {result.errors > 0 && <p className="exp-card__meta exp-card__meta--out">{result.errors} attempts failed with an error.</p>}
          </div>
        )}
      </div>
    </section>
  );
}

const COUNTERS = [
  ['repeats_answered', 'Repeats answered from saved results'],
  ['conflicts', 'Conflicts refused (real requests)'],
  ['late_calls', 'Late calls refused (window locked)'],
  ['expired_holds', 'Holds expired and returned'],
];

export function Counters({ counters }) {
  return (
    <section className="group" aria-labelledby="hood-count-h">
      <h2 id="hood-count-h" className="group__title">Live counters</h2>
      <p className="exp-card__meta">Counted from real requests to the server since the last stock reset. Lab runs are not counted: their conflicts show in the lab result above.</p>
      <dl className="hood__stats">
        {COUNTERS.map(([name, label]) => <Stat key={name} label={label} value={counters?.[name] ?? '–'} />)}
      </dl>
    </section>
  );
}

function Check({ ok, title, detail }) {
  return (
    <li className={`hood__check hood__check--${ok ? 'ok' : 'bad'}`}>
      <span className="hood__dot" aria-hidden="true" />
      <span className="hood__what"><strong>{title}</strong><span className="exp-card__meta">{detail}</span></span>
      <span className="hood__verdict">{ok ? 'OK' : 'Mismatch'}</span>
    </li>
  );
}

export function Checks({ checks }) {
  if (!checks) return null;
  const { tiers, rooms } = checks;
  return (
    <>
      <section className="group" aria-labelledby="hood-tiers-h">
        <h2 id="hood-tiers-h" className="group__title">Capacity = available + held + sold</h2>
        {tiers.length === 0 && <p className="exp-card__meta">No tiers yet.</p>}
        <ul className="exp-list">
          {tiers.map((t) => <Check key={`${t.event}-${t.tier}`} ok={t.ok} title={`${t.tier}, ${t.event}`} detail={`${t.capacity} = ${t.available} + ${t.held} + ${t.sold}`} />)}
        </ul>
      </section>
      <section className="group" aria-labelledby="hood-rooms-h">
        <h2 id="hood-rooms-h" className="group__title">Leaderboard total = ledger total</h2>
        <p className="exp-card__meta">
          {rooms.checked === 0 ? 'No rooms yet.' : `${rooms.checked} rooms checked, ${rooms.broken} mismatched. Showing ${rooms.rooms.length}.`}
        </p>
        <ul className="exp-list">
          {rooms.rooms.map((r, i) => <Check key={`${r.room}-${i}`} ok={r.ok} title={`Room ${r.room}`} detail={`leaderboard ${r.leaderboard_total}, ledger ${r.ledger_total}`} />)}
        </ul>
      </section>
    </>
  );
}

const FLOW = [
  ['Phone', 'The web app sends a request with a short-lived guest token.'],
  ['Server (FastAPI)', 'Checks the token and who you are in the room, then applies the rules.'],
  ['Database (PostgreSQL)', 'Keeps the only copy of the truth and enforces the rules that must never break.'],
  ['Firebase', 'Carries chat, who is online and the shared replay clock, directly between phones.'],
];

const PROTECTIONS = [
  ['Idempotency key', 'A bad network makes phones send things twice. The repeat gets the saved answer.'],
  ['Row lock on the tier', 'Two buyers cannot both take the last place: they are served one at a time.'],
  ['Check and change in one statement', 'There is no gap between "is there room?" and "take it".'],
  ['Unique constraints', 'One call per person per question, one host per room, one owner per seat.'],
  ['Server clock', 'A phone with a wrong clock cannot call after the lock or keep a hold for longer.'],
  ['Ledger, not a total', 'Points are rows that are only added, so a total can always be explained.'],
  ['Hold limit', 'One person cannot set aside every place without paying.'],
];

export function Architecture() {
  return (
    <section className="group" aria-labelledby="hood-arch-h">
      <h2 id="hood-arch-h" className="group__title">How it fits together</h2>
      <ol className="exp-list">
        {FLOW.map(([name, what]) => (
          <li key={name} className="exp-card hood__step">
            <span className="exp-card__title">{name}</span>
            <span className="exp-card__meta">{what}</span>
          </li>
        ))}
      </ol>
      <h3 className="hood__label">Why each protection exists</h3>
      <dl className="hood__why">
        {PROTECTIONS.map(([name, why]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd className="exp-card__meta">{why}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
