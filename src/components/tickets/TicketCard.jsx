// The booked ticket: a white, ticket-shaped card with a perforated tear line, the details of the
// booking and a real QR code that opens the ticket's check page. It only draws what it is given.
import { useEffect, useState } from 'react';
import { rupees, seatText } from '../../experiences/booking.js';
import { DEMO_LINE, STATUS_LABELS, formatRef, verifyPath, verifyUrl } from '../../tickets/ticket.js';

const day = (iso) => new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const time = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

/** The QR code, drawn once the small QR library has loaded (it is not in the first download). */
function Qr({ text }) {
  const [qr, setQr] = useState(null);
  useEffect(() => {
    let live = true;
    import('../../tickets/qr.js').then(({ qrPath }) => live && setQr(qrPath(text)));
    return () => {
      live = false;
    };
  }, [text]);
  if (!qr) return <span className="ticket__qr ticket__qr--wait" aria-hidden="true" />;
  return (
    <svg className="ticket__qr" viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label="QR code that opens this ticket's check page" shapeRendering="crispEdges">
      <rect width={qr.size} height={qr.size} className="ticket__qr-paper" />
      <path d={qr.path} className="ticket__qr-ink" />
    </svg>
  );
}

function Field({ label, children, wide = false }) {
  return (
    <div className={`ticket__field${wide ? ' ticket__field--wide' : ''}`}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/**
 * ticket: a booking from the server (paid). For a held or expired row of "My tickets", pass
 * `row` instead: the same card, with no seats and no QR code, because nothing was sold.
 */
export function TicketCard({ ticket = null, row = null, origin = globalThis.location?.origin ?? '' }) {
  const paid = Boolean(ticket);
  const info = ticket ?? row;
  const status = paid ? 'paid' : row.status;
  return (
    <article className={`ticket ticket--${status}`} aria-labelledby="ticket-event">
      <div className="ticket__main">
        <header className="ticket__head">
          <span className="ticket__brand">CricNgage</span>
          <span className={`ticket__stamp ticket__stamp--${status}`}>{STATUS_LABELS[status]}</span>
        </header>
        <p className="ticket__kicker">Match day experience</p>
        <h2 id="ticket-event" className="ticket__event">{info.event_name}</h2>
        <p className="ticket__where">{info.venue}</p>
        <dl className="ticket__fields">
          <Field label="Date">{day(info.starts_at)}</Field>
          <Field label="Time">{time(info.starts_at)}</Field>
          {paid && <Field label="Guest">{ticket.guest_name ?? 'Guest'}</Field>}
          <Field label="Tier">{info.tier_name}</Field>
          {paid && <Field label={ticket.seats.length === 1 ? 'Seat' : 'Seats'}>{seatText(ticket.seats).replace(/^Seats? /, '')}</Field>}
          <Field label="People">{info.quantity}</Field>
          {paid && <Field label="Total paid" wide>{rupees(ticket.total_paise)}</Field>}
        </dl>
      </div>
      <div className="ticket__stub">
        {paid && ticket.reference ? (
          <>
            <Qr text={verifyUrl(origin, ticket.reference)} />
            <div className="ticket__ref">
              <span className="ticket__ref-label">Booking reference</span>
              <span className="ticket__ref-code">{formatRef(ticket.reference)}</span>
              <a className="ticket__check" href={verifyPath(ticket.reference)} target="_blank" rel="noreferrer">Scan, or open the check page</a>
            </div>
          </>
        ) : !paid && (
          <p className="ticket__note">
            {status === 'held' ? 'These places are held for you. Pay before the timer runs out to get seat numbers.' : 'This hold ran out before payment. The places went back on sale.'}
          </p>
        )}
        <p className="ticket__demo">{DEMO_LINE}</p>
      </div>
    </article>
  );
}
