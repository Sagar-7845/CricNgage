// Tickets, the QR code, the rank ladder, the profile store and the new screens.
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import QRCode from 'qrcode';
import { describe, expect, it } from 'vitest';
import { ApiError, SESSION_KEY, createApiClient } from '../api/client.js';
import { FindBooking, MyTickets, TicketView } from '../components/experiences/views.jsx';
import { TicketCard } from '../components/tickets/TicketCard.jsx';
import { HOLD_KEY, createBookingStore } from '../experiences/store.js';
import { cleanName, createProfileStore } from '../profile/profile.js';
import { RANKS, rankFor } from '../profile/rank.js';
import { qrPath } from './qr.js';
import { DEMO_LINE, cleanRef, formatRef, lookupProblem, refFromPath, verifyPath, verifyUrl } from './ticket.js';

const draw = (Component, props) => renderToStaticMarkup(h(Component, props));
const noop = () => {};

function memoryStorage() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
}

const TICKET = {
  id: 'b1', reference: 'AB3DEFGH7K', guest_name: 'Asha', event_name: 'Comets vs Krakens', venue: 'Lighthouse Oval',
  starts_at: '2027-04-10T14:00:00Z', tier_name: 'Club', quantity: 2, seats: [7, 8], base_paise: 1200000,
  fee_paise: 120000, total_paise: 1320000, status: 'confirmed', payment: 'MOCK payment: no money was taken',
};
const ROW = (status, extra = {}) => ({
  status, hold_id: `h-${status}`, created_at: '2027-04-01T10:00:00Z', event_name: TICKET.event_name, venue: TICKET.venue,
  starts_at: TICKET.starts_at, tier_name: 'Club', quantity: 2, expires_at: '2027-04-01T10:05:00Z', ticket: null, ...extra,
});

describe('booking references and the check address', () => {
  it('formats and cleans a reference', () => {
    expect(formatRef('AB3DEFGH7K')).toBe('AB3DE-FGH7K');
    expect(cleanRef(' ab3de-fgh7k ')).toBe('AB3DEFGH7K');
    expect(formatRef('abc')).toBe('ABC');
  });

  it('builds the verify address and reads it back', () => {
    expect(verifyPath('ab3de-fgh7k')).toBe('/verify/AB3DEFGH7K');
    expect(verifyUrl('https://cricngage.vercel.app', 'AB3DEFGH7K')).toBe('https://cricngage.vercel.app/verify/AB3DEFGH7K');
    expect(refFromPath('/verify/AB3DEFGH7K')).toBe('AB3DEFGH7K');
    expect(refFromPath('/verify/ab3de-fgh7k/')).toBe('AB3DEFGH7K');
    for (const other of ['/', '/room/ABC123', '/verify/', '/verify/a/b', '/verify/<script>']) expect(refFromPath(other)).toBeNull();
  });

  it('says "not found" the same way for every miss', () => {
    expect(lookupProblem(new ApiError(404, 'Not found')).kind).toBe('not-found');
    expect(lookupProblem(new ApiError(0, 'x')).kind).toBe('offline');
    expect(lookupProblem(new ApiError(503, 'x')).kind).toBe('offline');
  });
});

describe('the QR code', () => {
  it('draws one square for every dark module, with a quiet border', () => {
    const url = verifyUrl('https://cricngage.vercel.app', 'AB3DEFGH7K');
    const { modules } = QRCode.create(url, { errorCorrectionLevel: 'M' });
    let dark = 0;
    for (let i = 0; i < modules.data.length; i += 1) dark += modules.data[i] ? 1 : 0;
    const qr = qrPath(url);
    expect(qr.size).toBe(modules.size + 4);
    expect(qr.path.match(/M/g)).toHaveLength(dark);
    expect(qr.path.startsWith('M2 2h1v1h-1z')).toBe(true); // the top-left finder pattern starts at the border
  });
});

describe('rank ladder', () => {
  it('has the ranks in order, starting from 0', () => {
    expect(RANKS.map((r) => r.name)).toEqual(['Net Bowler', 'Opener', 'Middle Order', 'Finisher', 'Captain', 'Legend']);
    expect(RANKS[0].min).toBe(0);
    RANKS.slice(1).forEach((r, i) => expect(r.min).toBeGreaterThan(RANKS[i].min));
  });

  it.each([
    [0, 'Net Bowler'], [49, 'Net Bowler'], [50, 'Opener'], [149, 'Opener'], [150, 'Middle Order'],
    [299, 'Middle Order'], [300, 'Finisher'], [599, 'Finisher'], [600, 'Captain'], [999, 'Captain'], [1000, 'Legend'], [50000, 'Legend'],
  ])('%i points is %s', (points, name) => {
    expect(rankFor(points).name).toBe(name);
  });

  it('says how far the next rank is, and treats bad input as 0', () => {
    expect(rankFor(120)).toMatchObject({ name: 'Opener', next: { name: 'Middle Order' }, toNext: 30 });
    expect(rankFor(1200)).toMatchObject({ name: 'Legend', next: null, toNext: 0 });
    expect(rankFor(-5).name).toBe('Net Bowler');
    expect(rankFor(undefined).points).toBe(0);
  });
});

describe('profile store', () => {
  function fakeApi(answers = {}) {
    const sent = [];
    const names = [];
    let user = 1;
    const table = { 'GET /me': () => ({ user_id: `u${user}`, name: user === 1 ? 'Asha' : 'Guest', points: user === 1 ? 160 : 0 }), ...answers };
    return {
      sent,
      names,
      setName: (n) => names.push(n),
      signOut: async () => {
        user += 1;
      },
      request: async (method, path, options = {}) => {
        sent.push({ route: `${method} ${path}`, ...options });
        const answer = table[`${method} ${path}`];
        if (answer instanceof Error) throw answer;
        return typeof answer === 'function' ? answer(options) : answer;
      },
    };
  }

  it('loads your name, points and rank', async () => {
    const store = createProfileStore({ api: fakeApi(), storage: memoryStorage() });
    await store.load();
    expect(store.getState()).toMatchObject({ status: 'ready', name: 'Asha', points: 160, rank: { name: 'Middle Order' } });
  });

  it('renames, and refuses an empty or long name without asking the server', async () => {
    const api = fakeApi({ 'PATCH /me': ({ body }) => ({ user_id: 'u1', name: body.name, points: 160 }) });
    const store = createProfileStore({ api, storage: memoryStorage() });
    expect(await store.rename('   ')).toBe(false);
    expect(await store.rename('x'.repeat(21))).toBe(false);
    expect(api.sent).toHaveLength(0);
    expect(await store.rename('  Asha K ')).toBe(true);
    expect(api.sent[0]).toMatchObject({ route: 'PATCH /me', body: { name: 'Asha K' } });
    expect(store.getState().name).toBe('Asha K');
    expect(cleanName(' Ok ')).toBe('Ok');
  });

  it('signs out: forgets held places, tells the rest of the app and becomes a new guest', async () => {
    const storage = memoryStorage();
    storage.setItem(HOLD_KEY, JSON.stringify({ id: 'h1' }));
    const api = fakeApi();
    const store = createProfileStore({ api, storage });
    await store.load();
    let told = 0;
    store.onSignOut(() => {
      told += 1;
    });
    await store.signOut();
    expect(storage.getItem(HOLD_KEY)).toBeNull();
    expect(told).toBe(1);
    expect(api.names.at(-1)).toBe('Guest');
    expect(store.getState()).toMatchObject({ name: 'Guest', points: 0, rank: { name: 'Net Bowler' }, busy: null });
  });

  it('ignores a late answer about the guest who signed out', async () => {
    let answer;
    const api = fakeApi({ 'GET /me': () => new Promise((r) => { answer = r; }) });
    const store = createProfileStore({ api, storage: memoryStorage() });
    const slow = store.load();
    const out = store.signOut();
    answer({ user_id: 'u1', name: 'Asha', points: 160 });
    await slow;
    expect(store.getState().name).not.toBe('Asha');
    while (api.sent.length < 2) await Promise.resolve(); // wait for the new guest's request
    answer({ user_id: 'u2', name: 'Guest', points: 0 });
    await out;
    expect(store.getState().name).toBe('Guest');
  });
});

describe('api client sign out', () => {
  it('drops the saved login and makes a brand new guest', async () => {
    const storage = memoryStorage();
    let guests = 0;
    const fetchImpl = async (url) => {
      guests += url.endsWith('/auth/guest') ? 1 : 0;
      const body = { token: `t${guests}`, user_id: `u${guests}`, expires_at: new Date(Date.now() + 3600000).toISOString() };
      return { ok: true, status: 201, headers: { get: () => null }, json: async () => body };
    };
    const client = createApiClient({ baseUrl: 'https://api.example', fetchImpl, storage });
    expect((await client.session()).userId).toBe('u1');
    const fresh = await client.signOut();
    expect(fresh.userId).toBe('u2');
    expect(JSON.parse(storage.getItem(SESSION_KEY)).userId).toBe('u2');
  });
});

describe('My tickets and Find my booking (store)', () => {
  function setup(table) {
    const sent = [];
    const api = {
      serverNow: () => Date.now(),
      request: async (method, path) => {
        sent.push(`${method} ${path}`);
        return table[`${method} ${path}`];
      },
      open: async (method, path, options) => {
        sent.push({ route: `${method} ${path}`, ...options });
        const answer = table[`${method} ${path}`];
        if (answer instanceof Error) throw answer;
        return answer;
      },
    };
    return { store: createBookingStore({ api, storage: memoryStorage() }), sent };
  }

  it('loads "My tickets" with the events', async () => {
    const rows = [ROW('held'), ROW('paid', { ticket: TICKET })];
    const t = setup({ 'GET /events': [], 'GET /bookings/me': [], 'GET /tickets/me': rows });
    await t.store.load();
    await Promise.resolve();
    expect(t.store.getState().mine).toEqual(rows);
  });

  it('finds a booking by reference and name, without a login', async () => {
    const t = setup({ 'POST /tickets/find': TICKET });
    await t.store.find(' ab3de-fgh7k ', ' Asha ');
    expect(t.sent[0]).toEqual({ route: 'POST /tickets/find', body: { reference: 'AB3DEFGH7K', name: 'Asha' } });
    expect(t.store.getState().ticket).toEqual(TICKET);
  });

  it('says "not found" for a wrong pair', async () => {
    const t = setup({ 'POST /tickets/find': new ApiError(404, 'Not found') });
    await t.store.find('AAAAAAAAAA', 'Asha');
    expect(t.store.getState()).toMatchObject({ ticket: null, busy: null, found: { kind: 'not-found' } });
  });
});

describe('ticket screens', () => {
  it('shows every detail on the paid ticket, the demo line and a QR placeholder until the code loads', () => {
    const html = draw(TicketCard, { ticket: TICKET, origin: 'https://cricngage.vercel.app' });
    for (const text of ['Asha', 'Comets vs Krakens', 'Lighthouse Oval', 'Club', '7 to 8', '₹13,200', 'AB3DE-FGH7K', DEMO_LINE, 'Paid', 'People']) {
      expect(html).toContain(text);
    }
    expect(html).toContain('href="/verify/AB3DEFGH7K"');
    expect(html).toContain('ticket__qr--wait');
  });

  it('shows a held or expired place on the same card, with no seats and no QR code', () => {
    const held = draw(TicketCard, { row: ROW('held') });
    expect(held).toContain('Held, not paid yet');
    expect(held).not.toContain('ticket__qr');
    expect(held).not.toContain('Seats');
    expect(draw(TicketCard, { row: ROW('expired') })).toContain('went back on sale');
    expect(draw(TicketView, { row: ROW('expired'), onClose: noop })).not.toContain('Receipt');
  });

  it('lists My tickets with their status, and says when there are none', () => {
    const html = draw(MyTickets, { rows: [ROW('held'), ROW('paid', { ticket: TICKET }), ROW('expired')], onOpen: noop });
    for (const text of ['My tickets', 'Held, not paid yet', 'Paid', 'Expired', 'ref AB3DE-FGH7K']) expect(html).toContain(text);
    expect(draw(MyTickets, { rows: [], onOpen: noop })).toContain('No tickets yet');
    expect(draw(MyTickets, { rows: null, onOpen: noop })).toContain('skeleton');
  });

  it('shows the find form and its neutral answer', () => {
    const html = draw(FindBooking, { busy: null, found: lookupProblem(new ApiError(404, 'Not found')), onFind: noop });
    expect(html).toContain('Find my booking');
    expect(html).toContain('Not found. Check the reference and the name.');
  });
});
