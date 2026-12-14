import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/client.js';
import { countdownText, feeBreakdown, mostPlaces, problem, rupees, seatText, secondsLeft } from './booking.js';
import { HOLD_KEY, createBookingStore } from './store.js';

const NOW = Date.parse('2027-04-01T10:00:00Z');
const EVENT = { id: 'e1', name: 'Comets vs Krakens', venue: 'Lighthouse Oval', starts_at: '2027-04-10T14:00:00Z' };
const TIER = { id: 't1', name: 'Club', capacity: 120, available: 120, price_per_person: 600000, max_per_booking: 8 };
const HOLD = { id: 'h1', tier_id: 't1', quantity: 2, status: 'active', expires_at: new Date(NOW + 300000).toISOString() };
const TICKET = { id: 'b1', quantity: 2, base_paise: 1200000, fee_paise: 120000, total_paise: 1320000, status: 'confirmed', seats: [1, 2] };

function memoryStorage() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
}

/** A pretend server: `answers[route]` is a value, or an ApiError to throw. */
function setup(answers = {}, storage = memoryStorage()) {
  const sent = [];
  const clock = { now: NOW };
  const table = {
    'GET /events': [EVENT],
    'GET /bookings/me': [],
    'GET /events/e1/tiers': [TIER],
    'POST /tiers/t1/holds': HOLD,
    'DELETE /holds/h1': { ...HOLD, status: 'cancelled' },
    'POST /holds/h1/pay': TICKET,
    ...answers,
  };
  const api = {
    serverNow: () => clock.now,
    request: async (method, path, options = {}) => {
      sent.push({ route: `${method} ${path}`, ...options });
      const answer = table[`${method} ${path}`];
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
  let keys = 0;
  const store = createBookingStore({ api, storage, makeKey: () => `key-${++keys}` });
  return { store, sent, clock, table, storage, state: () => store.getState() };
}

async function withHold(answers) {
  const t = setup(answers);
  await t.store.load();
  await t.store.openEvent(EVENT);
  await t.store.holdPlaces(TIER, 2);
  return t;
}

describe('booking rules', () => {
  it('shows money, fees, seats and the countdown', () => {
    expect(rupees(150000)).toBe('₹1,500');
    expect(rupees(150050)).toBe('₹1,500.50');
    expect(feeBreakdown(600000, 2)).toEqual({ base: 1200000, fee: 120000, total: 1320000 });
    expect(feeBreakdown(15, 1).fee).toBe(1);
    expect(countdownText(300)).toBe('5:00');
    expect(countdownText(9)).toBe('0:09');
    expect(secondsLeft(HOLD.expires_at, NOW)).toBe(300);
    expect(secondsLeft(HOLD.expires_at, NOW + 999999)).toBe(0);
    expect(mostPlaces({ ...TIER, available: 3 })).toBe(3);
    expect(seatText([4])).toBe('Seat 4');
    expect(seatText([4, 5, 6])).toBe('Seats 4 to 6');
  });

  it('explains a failure in plain words', () => {
    expect(problem(new ApiError(0, 'x')).kind).toBe('offline');
    expect(problem(new ApiError(500, 'x')).title).toBe('The server had a problem');
    expect(problem(new ApiError(503, 'x')).kind).toBe('offline'); // still waking up
    expect(problem(new ApiError(422, 'At most 6 places per booking')).text).toBe('At most 6 places per booking');
  });
});

describe('booking flow', () => {
  it('holds places, pays with the mock payment and shows the ticket', async () => {
    const t = await withHold();
    expect(t.state().hold).toMatchObject({ id: 'h1', quantity: 2, tierName: 'Club', eventName: EVENT.name, price: 600000 });
    expect(t.sent.find((s) => s.route === 'POST /tiers/t1/holds')).toMatchObject({ body: { quantity: 2 }, key: 'key-1' });
    await t.store.pay();
    expect(t.state().ticket).toEqual(TICKET);
    expect(t.state().tickets).toEqual([TICKET]);
    expect(t.state().hold).toBeNull();
    expect(t.storage.getItem(HOLD_KEY)).toBeNull();
  });

  it('keeps the hold across a refresh of the page', async () => {
    const first = await withHold();
    const again = setup({}, first.storage);
    expect(again.state().hold.id).toBe('h1');
  });

  it('cancels a hold', async () => {
    const t = await withHold();
    await t.store.cancel();
    expect(t.state().hold).toBeNull();
    expect(t.state().message.kind).toBe('cancelled');
  });

  it.each([
    [0, 'sold-out'],
    [1, 'not-enough'],
  ])('says so when only %i places are left', async (available, kind) => {
    const t = setup({ 'POST /tiers/t1/holds': new ApiError(409, 'Not enough places left'), 'GET /events/e1/tiers': [{ ...TIER, available }] });
    await t.store.openEvent(EVENT);
    await t.store.holdPlaces(TIER, 2);
    expect(t.state().message.kind).toBe(kind);
    expect(t.state().hold).toBeNull();
  });

  it('ends the hold when the countdown reaches zero', async () => {
    const t = await withHold();
    t.clock.now += 299000;
    t.store.checkExpiry();
    expect(t.state().hold).not.toBeNull();
    t.clock.now += 1000;
    t.store.checkExpiry();
    expect(t.state().hold).toBeNull();
    expect(t.state().message.kind).toBe('expired');
  });

  it('says the hold expired when the server refuses to take payment for it', async () => {
    const t = await withHold({ 'POST /holds/h1/pay': new ApiError(410, 'This hold has expired') });
    await t.store.pay();
    expect(t.state()).toMatchObject({ hold: null, ticket: null, message: { kind: 'expired' } });
  });

  it('keeps the hold when payment cannot reach the server, so you can try again', async () => {
    const t = await withHold({ 'POST /holds/h1/pay': new ApiError(0, 'Could not reach the server') });
    await t.store.pay();
    expect(t.state()).toMatchObject({ hold: { id: 'h1' }, message: { kind: 'offline' }, busy: null });
    t.table['POST /holds/h1/pay'] = TICKET;
    await t.store.pay();
    expect(t.state().ticket).toEqual(TICKET);
  });

  it('retries a hold that may have arrived with the same key, and a refused one with a new key', async () => {
    const t = setup({ 'POST /tiers/t1/holds': new ApiError(0, 'lost') });
    await t.store.openEvent(EVENT);
    await t.store.holdPlaces(TIER, 2);
    await t.store.holdPlaces(TIER, 2);
    t.table['POST /tiers/t1/holds'] = new ApiError(422, 'too many');
    await t.store.holdPlaces(TIER, 2);
    await t.store.holdPlaces(TIER, 2);
    expect(t.sent.filter((s) => s.route === 'POST /tiers/t1/holds').map((s) => s.key)).toEqual(['key-1', 'key-1', 'key-1', 'key-2']);
  });

  it('offers another try when the events cannot be loaded', async () => {
    const t = setup({ 'GET /events': new ApiError(0, 'down') });
    await t.store.load();
    expect(t.state()).toMatchObject({ failed: true, events: null, message: { kind: 'offline' } });
  });
});
