// The Experiences tab. It connects the booking store to the screens.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api, waker } from '../../api/index.js';
import { secondsLeft } from '../../experiences/booking.js';
import { createBookingStore } from '../../experiences/store.js';
import { ServerChip, ServerWaiting } from './ServerStatus.jsx';
import { EventList, HoldCard, Notice, TicketList, TicketView, TierList } from './views.jsx';

let shared = null; // one store for the whole visit, so switching tabs keeps your place

export default function ExperiencesPage() {
  const [store] = useState(() => (shared ??= createBookingStore({ api })));
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const [, setTick] = useState(0);

  const server = useSyncExternalStore(waker.subscribe, waker.getState);
  const awake = server.status === 'ready';

  // wake the server first; load once it answers (and again if it went away and came back)
  useEffect(() => {
    waker.wake();
  }, []);
  useEffect(() => {
    if (awake) store.load();
  }, [store, awake]);

  // a request did not get through: check whether the server has gone back to sleep
  useEffect(() => {
    if (state.message?.kind === 'offline') waker.wake();
  }, [state.message]);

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
      <ServerChip status={server.status} />
      {/* while the server is waking, the panel below says so: no second "cannot reach" line */}
      <Notice message={!awake && state.message?.kind === 'offline' ? null : state.message} />
      {state.failed && awake && <button type="button" className="btn btn--ghost btn--wide" onClick={store.load}>Try again</button>}
      {state.hold && <HoldCard hold={state.hold} seconds={secondsLeft(state.hold.expiresAt, api.serverNow())} busy={state.busy} onPay={store.pay} onCancel={store.cancel} />}
      {state.event ? (
        <TierList event={state.event} tiers={state.tiers} disabled={Boolean(state.busy) || Boolean(state.hold)} onHold={store.holdPlaces} onBack={store.closeEvent} />
      ) : (
        // nothing to list yet and the server is not answering: say why
        !awake && state.events === null ? <ServerWaiting status={server.status} onRetry={() => waker.wake()} /> : !state.failed && (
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
