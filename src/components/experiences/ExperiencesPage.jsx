// The Experiences tab. It connects the booking store to the screens.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api } from '../../api/index.js';
import { secondsLeft } from '../../experiences/booking.js';
import { createBookingStore } from '../../experiences/store.js';
import { EventList, HoldCard, Notice, TicketList, TicketView, TierList } from './views.jsx';

let shared = null; // one store for the whole visit, so switching tabs keeps your place

export default function ExperiencesPage() {
  const [store] = useState(() => (shared ??= createBookingStore({ api })));
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const [, setTick] = useState(0);

  useEffect(() => {
    store.load();
  }, [store]);

  // the countdown: redraw each second while places are held
  useEffect(() => {
    if (!state.hold) return undefined;
    const t = setInterval(() => {
      store.checkExpiry();
      setTick((n) => n + 1);
    }, 1000);
    return () => clearInterval(t);
  }, [store, state.hold]);

  // a new message or hold appears at the top: bring it into view, wherever you tapped
  const top = useRef(null);
  useEffect(() => {
    if (state.message) top.current?.scrollIntoView({ block: 'start' });
  }, [state.message]);

  if (state.ticket) return <TicketView ticket={state.ticket} onClose={store.closeTicket} />;
  return (
    <div className="exp" ref={top}>
      <Notice message={state.message} />
      {state.failed && <button type="button" className="btn btn--ghost btn--wide" onClick={store.load}>Try again</button>}
      {state.hold && <HoldCard hold={state.hold} seconds={secondsLeft(state.hold.expiresAt, api.serverNow())} busy={state.busy} onPay={store.pay} onCancel={store.cancel} />}
      {state.event ? (
        <TierList event={state.event} tiers={state.tiers} disabled={Boolean(state.busy) || Boolean(state.hold)} onHold={store.holdPlaces} onBack={store.closeEvent} />
      ) : (
        !state.failed && (
          <>
            <section className="group" aria-labelledby="exp-h">
              <h2 id="exp-h" className="group__title">Match day experiences</h2>
              <EventList events={state.events} onOpen={store.openEvent} />
            </section>
            <TicketList tickets={state.tickets} onShow={store.showTicket} />
          </>
        )
      )}
    </div>
  );
}
