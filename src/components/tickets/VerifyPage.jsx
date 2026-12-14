// What a ticket's QR code opens (/verify/REFERENCE). Anyone may open it: it shows the event,
// tier, seats and whether the booking is paid, and nothing about the person who booked.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { api, waker } from '../../api/index.js';
import { eventDate, seatText } from '../../experiences/booking.js';
import { DEMO_LINE, formatRef, lookupProblem } from '../../tickets/ticket.js';
import { ServerWaiting } from '../experiences/ServerStatus.jsx';

export default function VerifyPage({ reference }) {
  const server = useSyncExternalStore(waker.subscribe, waker.getState);
  const [result, setResult] = useState(null); // { ticket } or { problem }

  useEffect(() => {
    waker.wake();
  }, []);
  useEffect(() => {
    if (server.status !== 'ready' || result) return;
    api.open('GET', `/tickets/verify/${reference}`)
      .then((ticket) => setResult({ ticket }))
      .catch((e) => setResult({ problem: lookupProblem(e) }));
  }, [server.status, reference, result]);

  const ticket = result?.ticket;
  const notFound = result?.problem?.kind === 'not-found';
  return (
    <main className="screen verify">
      <p className="verify__brand">CricNgage ticket check</p>
      <p className="verify__ref">Reference {formatRef(reference)}</p>
      {!result && <ServerWaiting status={server.status} onRetry={() => waker.wake()} />}
      {ticket && (
        <section className={`verify__card verify__card--${ticket.paid ? 'ok' : 'bad'}`} aria-live="polite">
          <p className="verify__verdict">{ticket.paid ? 'Valid demo ticket' : 'Not paid'}</p>
          <h1 className="verify__event">{ticket.event_name}</h1>
          <p>{ticket.venue}, {eventDate(ticket.starts_at)}</p>
          <p className="verify__seats">{ticket.tier_name}: {seatText(ticket.seats)}, {ticket.quantity} {ticket.quantity === 1 ? 'person' : 'people'}</p>
        </section>
      )}
      {result?.problem && (
        <section className="verify__card verify__card--bad" aria-live="polite">
          <p className="verify__verdict">{notFound ? 'Not found' : 'Could not check'}</p>
          <p>{notFound ? 'There is no booking with this reference.' : result.problem.text}</p>
          {!notFound && <button type="button" className="btn btn--ghost btn--wide" onClick={() => setResult(null)}>Try again</button>}
        </section>
      )}
      <p className="verify__demo">{DEMO_LINE}</p>
      <a className="btn btn--primary btn--wide" href="/">Open CricNgage</a>
    </main>
  );
}
