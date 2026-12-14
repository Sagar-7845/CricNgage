// The booking flow: browse events and tiers, hold places, cancel or pay (mock), see the ticket.
// A small store with no React in it, so it can be tested with a pretend server. The screens
// read `getState()` and call the actions.
import { newKey } from '../api/client.js';
import { cleanRef, lookupProblem } from '../tickets/ticket.js';
import * as say from './booking.js';

export const HOLD_KEY = 'cricngage.hold'; // so a refresh does not lose your held places

export function createBookingStore({ api, storage = globalThis.localStorage, makeKey = newKey }) {
  let state = {
    events: null, // null while loading
    event: null, // the event whose tiers are on screen
    tiers: null,
    tickets: [],
    mine: null, // "My tickets": paid, held and expired, newest first (null until loaded)
    found: null, // { kind, text } after a "Find my booking" that did not find one
    hold: readHold(),
    ticket: null, // the ticket on screen
    busy: null, // 'load' | 'hold' | 'cancel' | 'pay'
    message: null,
    failed: false, // the list could not be loaded
  };
  const listeners = new Set();
  // a hold request that may or may not have arrived: retrying must use the same key
  let pendingKey = null;

  function set(patch) {
    state = { ...state, ...patch };
    if ('hold' in patch) writeHold(patch.hold);
    listeners.forEach((l) => l());
  }

  function readHold() {
    try {
      return JSON.parse(storage.getItem(HOLD_KEY));
    } catch {
      return null;
    }
  }

  function writeHold(hold) {
    try {
      if (hold) storage.setItem(HOLD_KEY, JSON.stringify(hold));
      else storage.removeItem(HOLD_KEY);
    } catch {
      // storage is blocked: the hold is still on screen until the page closes
    }
  }

  async function loadTiers(event) {
    const tiers = await api.request('GET', `/events/${event.id}/tiers`);
    if (state.event?.id === event.id) set({ tiers });
    return tiers;
  }

  const reloadTiers = () => (state.event ? loadTiers(state.event).catch(() => null) : Promise.resolve(null));

  async function load() {
    set({ busy: 'load', failed: false, message: null });
    try {
      const [events, tickets] = [await api.request('GET', '/events'), await api.request('GET', '/bookings/me')];
      set({ events, tickets, busy: null });
      checkExpiry();
      loadMine();
    } catch (e) {
      set({ busy: null, failed: true, message: say.problem(e) });
    }
  }

  /** "My tickets". A failure here is quiet: the rest of the page still works. */
  async function loadMine() {
    try {
      const mine = await api.request('GET', '/tickets/me');
      if (Array.isArray(mine)) set({ mine });
    } catch {
      // keep the last list on screen
    }
  }

  /** Find a ticket from any device: the reference and the guest's name must both match. */
  async function find(reference, name) {
    if (state.busy) return;
    set({ busy: 'find', found: null });
    try {
      const ticket = await api.open('POST', '/tickets/find', { body: { reference: cleanRef(reference), name: String(name ?? '').trim() } });
      set({ busy: null, ticket });
    } catch (e) {
      set({ busy: null, found: lookupProblem(e) });
    }
  }

  async function openEvent(event) {
    set({ event, tiers: null, message: null });
    try {
      await loadTiers(event);
    } catch (e) {
      set({ event: null, message: say.problem(e) });
    }
  }

  const closeEvent = () => set({ event: null, tiers: null, message: null });

  async function holdPlaces(tier, quantity) {
    if (state.busy || state.hold) return;
    set({ busy: 'hold', message: null });
    const request = `${tier.id}:${quantity}`;
    if (pendingKey?.request !== request) pendingKey = { request, key: makeKey() };
    try {
      const hold = await api.request('POST', `/tiers/${tier.id}/holds`, { body: { quantity }, key: pendingKey.key });
      pendingKey = null;
      set({
        busy: null,
        message: say.held(hold.quantity),
        hold: { id: hold.id, quantity: hold.quantity, expiresAt: hold.expires_at, tierName: tier.name, eventName: state.event.name, price: tier.price_per_person },
      });
      reloadTiers();
      loadMine();
    } catch (e) {
      if (e.status !== 0) pendingKey = null; // the server answered: the next try is a new request
      let message = say.problem(e);
      if (e.status === 409) {
        // ask how many are left now, to say the right thing
        const now = (await reloadTiers())?.find((t) => t.id === tier.id);
        if (now?.available === 0) message = say.soldOut(tier.name);
        else if (now && now.available < quantity) message = say.notEnough(tier.name, now.available);
      }
      set({ busy: null, message });
    }
  }

  /** The hold is gone (expired, or no longer ours): say so and show the true counts. */
  function dropHold(message) {
    set({ busy: null, hold: null, message });
    reloadTiers();
    loadMine();
  }

  /** Called every second by the screen. */
  function checkExpiry() {
    if (state.hold && state.busy !== 'pay' && say.secondsLeft(state.hold.expiresAt, api.serverNow()) === 0) dropHold(say.expired());
  }

  async function cancel() {
    if (state.busy || !state.hold) return;
    set({ busy: 'cancel', message: null });
    try {
      await api.request('DELETE', `/holds/${state.hold.id}`);
      dropHold(say.cancelled());
    } catch (e) {
      if (e.status === 403 || e.status === 404) dropHold(say.expired());
      else set({ busy: null, message: say.problem(e) });
    }
  }

  /** Mock payment: no money moves. Safe to repeat, the server makes one booking per hold. */
  async function pay() {
    if (state.busy || !state.hold) return;
    set({ busy: 'pay', message: null });
    try {
      const ticket = await api.request('POST', `/holds/${state.hold.id}/pay`);
      set({ busy: null, hold: null, ticket, tickets: [...state.tickets.filter((t) => t.id !== ticket.id), ticket] });
      reloadTiers();
      loadMine();
    } catch (e) {
      if ([403, 404, 409, 410].includes(e.status)) dropHold(say.expired());
      else set({ busy: null, message: say.problem(e) }); // keep the hold: try again
    }
  }

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    load,
    openEvent,
    closeEvent,
    holdPlaces,
    cancel,
    pay,
    checkExpiry,
    loadMine,
    find,
    showTicket: (ticket) => set({ ticket, message: null }),
    closeTicket: () => set({ ticket: null }),
  };
}
