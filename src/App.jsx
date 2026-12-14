import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { StadiumBackdrop } from './components/stadium/StadiumBackdrop.jsx';
import { introSeen, markIntroSeen } from './components/intro/intro-state.js';
import { useFx } from './fx/fx.js';
import MatchApp from './MatchApp.jsx';
import { Skeleton } from './components/experiences/Skeleton.jsx';
import { HomeScreen } from './components/HomeScreen.jsx';
import { ProfileScreen } from './components/rooms/RoomEntry.jsx';
import { codeFromPath, roomPath } from './rooms/code.js';
import { getRoomsDb, roomsConfigured } from './rooms/firebase.js';
import { loadIdentity, saveIdentity } from './rooms/identity.js';
import { loadRoomMemory, saveRoomMemory } from './rooms/preferences.js';
import { createRoom, joinRoom } from './rooms/roomApi.js';
import { useRoom } from './rooms/useRoom.js';
import { useDemoRoom } from './demo/useDemoRoom.js';
import { apiEnabled } from './api/config.js';
import { hoodRoute } from './ops/ops.js';
import { refFromPath } from './tickets/ticket.js';
import { useRivalryTheme } from './theme/useRivalryTheme.js';
import { loadTeam } from './match/preferences.js';
import matchJson from './data/ipl-1529276.json';

const TEAMS = matchJson.info.teams;

const Intro = lazy(() => import('./components/intro/Intro.jsx')); // the opening shot loads only when it plays
const HoodPage = lazy(() => import('./components/hood/HoodPage.jsx')); // hidden at #/hood, only with a server
const VerifyPage = lazy(() => import('./components/tickets/VerifyPage.jsx')); // what a ticket's QR code opens

/** The landing screen, themed from the two teams and the team you back (if you chose one before). */
function HomeThemed({ onLive, onDemo }) {
  const teams = matchJson.info.teams;
  useRivalryTheme(teams, loadTeam(teams));
  const fx = useFx();
  const [intro, setIntro] = useState(() => !introSeen());
  const finish = useCallback(() => {
    markIntroSeen();
    setIntro(false);
  }, []);
  return (
    <>
      <StadiumBackdrop lit={4} still={fx.motionOff} />
      <div className="app"><HomeScreen teams={teams} onLive={onLive} onDemo={onDemo} /></div>
      <AnimatePresence>
        {intro && (
          <Suspense fallback={null}>
            <Intro key="intro" onDone={finish} />
          </Suspense>
        )}
      </AnimatePresence>
    </>
  );
}

/** The Demo Tour: a solo reviewer inside a simulated room with four bot fans, entirely local. */
function DemoApp({ onExit, onRestart, onInvite }) {
  const [team] = useState(() => matchJson.info.teams[1]);
  const room = useDemoRoom({ team });
  const demo = useMemo(
    () => ({
      onExit,
      onRestart,
      invite: { available: roomsConfigured, create: async () => onInvite.create(), open: (code) => onInvite.open(code) },
    }),
    [onExit, onRestart, onInvite],
  );
  return <MatchApp session={room} demo={demo} />;
}

/** A room you are in: connects, then hands the shared feed and room to the match companion. */
function RoomApp({ code, identity, team, onLeave }) {
  const room = useRoom({ code, identity, team });

  const leave = useCallback(async () => {
    await room.leave();
    onLeave();
  }, [room, onLeave]);

  if (room.status === 'not-found') {
    return (
      <main className="screen profile">
        <header className="contest__head">
          <span className="tape-bar tape-bar--leather" aria-hidden="true" />
          <p className="start__kicker">Room {code}</p>
          <h1 className="contest__title">Room not found</h1>
        </header>
        <section className="panel">
          <p>Check the code, or ask the host for a new link.</p>
          <button type="button" className="btn btn--primary btn--wide" onClick={onLeave}>Back to match</button>
        </section>
      </main>
    );
  }
  if (room.status === 'error') {
    return (
      <main className="screen profile">
        <header className="contest__head">
          <span className="tape-bar tape-bar--leather" aria-hidden="true" />
          <h1 className="contest__title">Rooms unavailable</h1>
        </header>
        <section className="panel">
          <p>{room.error ?? 'Could not reach the room.'} Solo mode still works.</p>
          <button type="button" className="btn btn--primary btn--wide" onClick={onLeave}>Back to solo</button>
        </section>
      </main>
    );
  }
  if (room.status === 'connecting') {
    return (
      <main className="screen profile">
        <p className="prompt" role="status">Joining room {code}…</p>
        <Skeleton label="Loading the room" />
      </main>
    );
  }
  return <MatchApp session={room} rooms={{ onLeave: leave, available: true }} />;
}

/**
 * The app root: solo mode, or a room. Rooms need the Firebase variables; without them the
 * app says "Rooms unavailable" and solo mode carries on as before.
 */
export default function App() {
  const hood = useHood();
  // /verify/REFERENCE, from a ticket's QR code. Only with a server; otherwise the app opens as usual.
  const [verifyRef] = useState(() => (apiEnabled ? refFromPath(window.location.pathname) : null));
  if (verifyRef) {
    return (
      <Suspense fallback={<Skeleton />}>
        <VerifyPage reference={verifyRef} />
      </Suspense>
    );
  }
  if (!hood) return <Main />;
  return (
    <Suspense fallback={<Skeleton />}>
      <HoodPage onClose={() => { window.location.hash = ''; }} />
    </Suspense>
  );
}

/** True while the address ends in #/hood and there is a server to look inside. */
function useHood() {
  const read = () => apiEnabled && hoodRoute(window.location.hash);
  const [hood, setHood] = useState(read);
  useEffect(() => {
    const onHash = () => setHood(read());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return hood;
}

function Main() {
  const available = roomsConfigured;
  const [identity, setIdentity] = useState(() => loadIdentity());
  const urlCode = useMemo(() => codeFromPath(window.location.pathname), []);

  const [flow, setFlow] = useState(() => {
    if (!urlCode) return { name: 'home' };
    const memory = loadRoomMemory(urlCode);
    const saved = loadIdentity();
    if (available && memory && saved.nickname) return { name: 'room', code: urlCode, team: memory.team };
    return { name: 'profile', intent: 'join', code: urlCode };
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // The address bar shows the share link while you are in a room.
  useEffect(() => {
    const want = flow.name === 'room' ? roomPath(flow.code) : '/';
    if (window.location.pathname !== want) window.history.replaceState(null, '', want);
  }, [flow]);

  const toSolo = useCallback(() => {
    saveRoomMemory(null);
    setError('');
    setFlow({ name: 'solo' });
  }, []);

  async function submitProfile({ nickname, team }) {
    const next = { ...identity, nickname };
    setIdentity(next);
    saveIdentity(next);
    setBusy(true);
    setError('');
    try {
      const db = getRoomsDb();
      const code = flow.intent === 'create' ? await createRoom(db, next, team) : flow.code;
      if (flow.intent === 'join') await joinRoom(db, code, next, team);
      saveRoomMemory(code, team);
      setFlow({ name: 'room', code, team });
    } catch (e) {
      setError(e.message === 'not-found' ? `There is no room ${flow.code}. Check the code.` : 'Could not reach the room. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  const inviteApi = {
    create: async () => {
      const next = identity ?? { id: loadIdentity().id, nickname: 'Host' };
      return createRoom(getRoomsDb(), next, matchJson.info.teams[1]);
    },
    open: (code) => {
      saveRoomMemory(code, matchJson.info.teams[1]);
      setFlow({ name: 'room', code, team: matchJson.info.teams[1] });
    },
  };

  const rooms = {
    available,
    onCreate: () => setFlow({ name: 'profile', intent: 'create' }),
    onJoin: (code) => setFlow({ name: 'profile', intent: 'join', code }),
    onHome: () => setFlow({ name: 'home' }),
  };

  if (flow.name === 'home') {
    return <HomeThemed onLive={() => setFlow({ name: 'solo' })} onDemo={() => setFlow({ name: 'demo', run: 0 })} />;
  }
  if (flow.name === 'demo') {
    return (
      <DemoApp
        key={`demo-${flow.run}`}
        onExit={() => setFlow({ name: 'home' })}
        onRestart={() => setFlow((f) => ({ name: 'demo', run: f.run + 1 }))}
        onInvite={inviteApi}
      />
    );
  }
  if (flow.name === 'profile') {
    if (!available) {
      return (
        <main className="screen profile">
          <header className="contest__head">
            <span className="tape-bar tape-bar--leather" aria-hidden="true" />
            <h1 className="contest__title">Rooms unavailable</h1>
          </header>
          <section className="panel">
            <p>Rooms are not set up on this copy of CricNgage. Solo mode works as usual.</p>
            <button type="button" className="btn btn--primary btn--wide" onClick={toSolo}>Play solo</button>
          </section>
        </main>
      );
    }
    return (
      <ProfileScreen
        intent={flow.intent}
        code={flow.code}
        nickname={identity.nickname}
        team={loadRoomMemory(flow.code ?? '')?.team ?? null}
        teams={TEAMS}
        busy={busy}
        error={error}
        onSubmit={submitProfile}
        onCancel={toSolo}
      />
    );
  }
  if (flow.name === 'room') {
    return <RoomApp key={flow.code} code={flow.code} identity={identity} team={flow.team} onLeave={toSolo} />;
  }
  return <MatchApp key="solo" rooms={rooms} />;
}
