// The booking screens. Each one only draws what it is given and reports taps.
import { useState } from 'react';
import { countdownText, eventDate, feeBreakdown, mostPlaces, rupees, seatText } from '../../experiences/booking.js';
import { Stepper } from '../room/Stepper.jsx';
import { Empty } from '../ui/Empty.jsx';
import { IconDate, IconTicket } from '../icons.jsx';
import { STATUS_LABELS, formatRef } from '../../tickets/ticket.js';
import { TicketCard } from '../tickets/TicketCard.jsx';
import { Skeleton } from './Skeleton.jsx';

export function EventList({ events, onOpen }) {
  if (events === null) return <Skeleton label="Loading events" />;
  if (events.length === 0) return <Empty icon={IconDate}>No events yet. Check back soon.</Empty>;
  return (
    <ul className="exp-list">
      {events.map((e) => (
        <li key={e.id}>
          <button type="button" className="exp-card exp-card--button" onClick={() => onOpen(e)}>
            <span className="exp-card__title">{e.name}</span>
            <span className="exp-card__meta">{e.venue}</span>
            <span className="exp-card__meta">{eventDate(e.starts_at)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Tier({ tier, disabled, onHold }) {
  const [quantity, setQuantity] = useState(1);
  const none = tier.available === 0;
  const chosen = Math.min(quantity, mostPlaces(tier));
  return (
    <li className="exp-card">
      <div className="exp-card__head">
        <span className="exp-card__title">{tier.name}</span>
        <span className="exp-card__price">{rupees(tier.price_per_person)} <small>each</small></span>
      </div>
      <p className={`exp-card__meta${none ? ' exp-card__meta--out' : ''}`}>
        {none ? 'Sold out' : `${tier.available} of ${tier.capacity} left, up to ${tier.max_per_booking} per booking`}
      </p>
      {!none && (
        <div className="exp-card__actions">
          <Stepper label={`${tier.name} places`} value={chosen} min={1} max={mostPlaces(tier)} onChange={setQuantity} />
          <button type="button" className="btn btn--primary" disabled={disabled} onClick={() => onHold(tier, chosen)}>Hold</button>
        </div>
      )}
    </li>
  );
}

export function TierList({ event, tiers, disabled, onHold, onBack }) {
  return (
    <section className="group" aria-labelledby="exp-tiers-h">
      <button type="button" className="btn btn--ghost btn--s exp-back" onClick={onBack}>All events</button>
      <h2 id="exp-tiers-h" className="group__title">{event.name}</h2>
      <p className="exp-card__meta">{event.venue}, {eventDate(event.starts_at)}</p>
      {tiers === null ? <Skeleton label="Loading places" /> : (
        <ul className="exp-list">
          {tiers.map((t) => <Tier key={t.id} tier={t} disabled={disabled} onHold={onHold} />)}
        </ul>
      )}
    </section>
  );
}

function Fees({ base, fee, total, quantity }) {
  return (
    <dl className="fees">
      <div><dt>Places ({quantity})</dt><dd>{rupees(base)}</dd></div>
      <div><dt>Booking fee (10%)</dt><dd>{rupees(fee)}</dd></div>
      <div className="fees__total"><dt>Total</dt><dd>{rupees(total)}</dd></div>
    </dl>
  );
}

export function HoldCard({ hold, seconds, busy, onPay, onCancel }) {
  return (
    <section className="exp-card exp-card--hold" aria-labelledby="exp-hold-h">
      <div className="exp-card__head">
        <h2 id="exp-hold-h" className="exp-card__title">Your hold</h2>
        <span className={`exp-timer${seconds <= 30 ? ' exp-timer--low' : ''}`} role="timer" aria-label="Time left to pay">{countdownText(seconds)}</span>
      </div>
      <p className="exp-card__meta">{hold.eventName}, {hold.tierName}</p>
      <Fees {...feeBreakdown(hold.price, hold.quantity)} quantity={hold.quantity} />
      <button type="button" className="btn btn--primary btn--wide" disabled={Boolean(busy)} onClick={onPay}>
        {busy === 'pay' ? 'Paying…' : 'Pay (mock payment)'}
      </button>
      <p className="exp-mock">Mock payment: no money is taken and no card is asked for.</p>
      <button type="button" className="btn btn--ghost btn--wide" disabled={Boolean(busy)} onClick={onCancel}>
        {busy === 'cancel' ? 'Cancelling…' : 'Cancel hold'}
      </button>
    </section>
  );
}

/** The ticket card, then the receipt under it. `row` instead of `ticket`: a held or expired place. */
export function TicketView({ ticket = null, row = null, onClose }) {
  return (
    <section className="exp exp-ticket" aria-label="Your ticket">
      <TicketCard ticket={ticket} row={row} />
      {ticket && (
        <div className="exp-card exp-receipt">
          <h3 className="group__title">Receipt</h3>
          <p className="exp-card__meta">{ticket.tier_name}: {seatText(ticket.seats)}</p>
          <Fees base={ticket.base_paise} fee={ticket.fee_paise} total={ticket.total_paise} quantity={ticket.quantity} />
          <p className="exp-mock">{ticket.payment}</p>
        </div>
      )}
      <button type="button" className="btn btn--primary btn--wide" onClick={onClose}>Done</button>
    </section>
  );
}

/** "My tickets": every booking and hold of this guest, newest first. Each row opens its card. */
export function MyTickets({ rows, onOpen }) {
  return (
    <section className="group" aria-labelledby="exp-my-h" id="my-tickets">
      <h2 id="exp-my-h" className="group__title">My tickets</h2>
      {rows === null ? <Skeleton label="Loading your tickets" /> : rows.length === 0 ? (
        <Empty icon={IconTicket}>No tickets yet. Hold places above to book one.</Empty>
      ) : (
        <ul className="exp-list">
          {rows.map((r) => (
            <li key={r.hold_id}>
              <button type="button" className="exp-card exp-card--button my-ticket" onClick={() => onOpen(r)}>
                <span className="exp-card__head">
                  <span className="exp-card__title">{r.event_name}</span>
                  <span className={`my-ticket__status my-ticket__status--${r.status}`}>{STATUS_LABELS[r.status]}</span>
                </span>
                <span className="exp-card__meta">
                  {r.tier_name}, {r.quantity} {r.quantity === 1 ? 'person' : 'people'}
                  {r.ticket ? `, ${seatText(r.ticket.seats)}, ref ${formatRef(r.ticket.reference)}` : ''}
                </span>
                <span className="exp-card__meta">{eventDate(r.starts_at)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Find a ticket from another device: the reference plus the name it was booked under. */
export function FindBooking({ busy, found, onFind }) {
  const [reference, setReference] = useState('');
  const [name, setName] = useState('');
  return (
    <section className="group" aria-labelledby="exp-find-h">
      <h2 id="exp-find-h" className="group__title">Find my booking</h2>
      <form
        className="find-form"
        onSubmit={(e) => {
          e.preventDefault();
          onFind(reference, name);
        }}
      >
        <label className="find-form__field">
          <span>Booking reference</span>
          <input className="field" value={reference} maxLength={20} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="ABCDE-FGH23" onChange={(e) => setReference(e.target.value)} />
        </label>
        <label className="find-form__field">
          <span>Guest name on the booking</span>
          <input className="field" value={name} maxLength={20} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        </label>
        <button type="submit" className="btn btn--ghost btn--wide" disabled={busy === 'find' || !reference.trim() || !name.trim()}>
          {busy === 'find' ? 'Looking…' : 'Find booking'}
        </button>
        <div aria-live="polite">{found && <p className={`exp-notice exp-notice--${found.kind === 'not-found' ? 'error' : found.kind}`}>{found.text}</p>}</div>
      </form>
    </section>
  );
}

export function TicketList({ tickets, onShow }) {
  if (tickets.length === 0) return null;
  return (
    <section className="group" aria-labelledby="exp-mine-h">
      <h2 id="exp-mine-h" className="group__title">Your tickets</h2>
      <ul className="exp-list">
        {tickets.map((t) => (
          <li key={t.id}>
            <button type="button" className="exp-card exp-card--button" onClick={() => onShow(t)}>
              <span className="exp-card__title">{t.event_name}</span>
              <span className="exp-card__meta">{t.tier_name}: {seatText(t.seats)}, {rupees(t.total_paise)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Notice({ message }) {
  return (
    <div aria-live="polite">
      {message && (
        <p className={`exp-notice exp-notice--${message.kind}`}>
          <strong>{message.title}.</strong> {message.text}
        </p>
      )}
    </div>
  );
}
