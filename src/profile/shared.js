// The one profile store and one booking store for the whole visit (only when a server is set),
// so switching pages keeps your place, and signing out can clear both.
import { api } from '../api/index.js';
import { createBookingStore } from '../experiences/store.js';
import { createProfileStore } from './profile.js';

export const profile = api ? createProfileStore({ api }) : null;

let bookings = null;
export const bookingStore = () => (bookings ??= createBookingStore({ api }));

// a new guest must not see the old guest's tickets or held places
profile?.onSignOut(() => {
  bookings = null;
});

// "My tickets" in the profile menu: the Experiences page scrolls to the list when it opens
let wantTickets = false;
export const askForTickets = () => {
  wantTickets = true;
};
export const takeTicketsRequest = () => {
  const wanted = wantTickets;
  wantTickets = false;
  return wanted;
};
