// The booking screens, drawn to HTML and checked for what a person would see.
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ServerChip, ServerWaiting } from '../components/experiences/ServerStatus.jsx';
import { EventList, HoldCard, Notice, TicketList, TicketView, TierList } from '../components/experiences/views.jsx';
import { soldOut } from './booking.js';

const draw = (Component, props) => renderToStaticMarkup(h(Component, props));
const noop = () => {};
const EVENT = { id: 'e1', name: 'Comets vs Krakens', venue: 'Lighthouse Oval', starts_at: '2027-04-10T14:00:00Z' };
const TIERS = [
  { id: 't1', name: 'Lounge', capacity: 40, available: 0, price_per_person: 1500000, max_per_booking: 6 },
  { id: 't2', name: 'Club', capacity: 120, available: 90, price_per_person: 600000, max_per_booking: 8 },
];
const TICKET = { id: 'b1', event_name: EVENT.name, venue: EVENT.venue, starts_at: EVENT.starts_at, tier_name: 'Club', quantity: 2, seats: [7, 8], base_paise: 1200000, fee_paise: 120000, total_paise: 1320000, status: 'confirmed', payment: 'MOCK payment: no money was taken' };

describe('booking screens', () => {
  it('shows a skeleton while loading and a friendly line when there is nothing', () => {
    expect(draw(EventList, { events: null, onOpen: noop })).toContain('skeleton');
    expect(draw(EventList, { events: [], onOpen: noop })).toContain('No events yet');
    expect(draw(TierList, { event: EVENT, tiers: null, onHold: noop, onBack: noop })).toContain('skeleton');
  });

  it('lists events and tiers, with no Hold button for a sold out tier', () => {
    expect(draw(EventList, { events: [EVENT], onOpen: noop })).toContain('Lighthouse Oval');
    const html = draw(TierList, { event: EVENT, tiers: TIERS, disabled: false, onHold: noop, onBack: noop });
    expect(html).toContain('Sold out');
    expect(html).toContain('90 of 120 left');
    expect(html).toContain('₹15,000');
    expect(html.match(/>Hold</g)).toHaveLength(1);
  });

  it('shows the countdown, the fees and a clearly labelled mock payment', () => {
    const html = draw(HoldCard, { hold: { eventName: EVENT.name, tierName: 'Club', quantity: 2, price: 600000 }, seconds: 299, busy: null, onPay: noop, onCancel: noop });
    expect(html).toContain('4:59');
    expect(html).toContain('Pay (mock payment)');
    expect(html).toContain('no money is taken');
    expect(html).toContain('₹13,200');
    expect(html).toContain('Cancel hold');
  });

  it('shows the ticket with seat numbers and the fee breakdown', () => {
    const html = draw(TicketView, { ticket: TICKET, onClose: noop });
    for (const text of ['Seats 7 to 8', '₹12,000', '₹1,200', '₹13,200', 'MOCK payment']) expect(html).toContain(text);
    expect(draw(TicketList, { tickets: [TICKET], onShow: noop })).toContain('Your tickets');
    expect(draw(TicketList, { tickets: [], onShow: noop })).toBe('');
  });

  it('shows a chip, a friendly waking message and a way to try again', () => {
    expect(draw(ServerChip, { status: 'ready' })).toContain('Server ready');
    expect(draw(ServerChip, { status: 'waking' })).toContain('Waking the server');
    const waking = draw(ServerWaiting, { status: 'waking', onRetry: noop });
    expect(waking).toContain('this can take up to a minute');
    expect(waking).toContain('skeleton');
    expect(draw(ServerWaiting, { status: 'checking', onRetry: noop })).not.toContain('a minute');
    expect(draw(ServerWaiting, { status: 'down', onRetry: noop })).toContain('Try again');
  });

  it('announces messages', () => {
    const html = draw(Notice, { message: soldOut('Lounge') });
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('Sold out');
  });
});
