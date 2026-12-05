import { useEffect, useMemo, useState } from 'react';
import { clearModel, loadModel, saveModel } from './game/memoryStore.js';
import { shortName } from './match/cricsheet.js';
import { createCurrentFeed } from './match/currentMatch.js';
import { contestFinished, contestSummary, scoreboard } from './match/stats.js';
import { createTriggerState, stepTriggers } from './match/triggers.js';
import { useMatchFeed } from './hooks/useMatchFeed.js';
import { DuelScreen } from './components/DuelScreen.jsx';
import { ResultScreen } from './components/ResultScreen.jsx';
import { SettingsSheet } from './components/SettingsSheet.jsx';
import { StartScreen } from './components/StartScreen.jsx';
import { ContestSetup } from './components/room/ContestSetup.jsx';
import { LiveStrip } from './components/room/LiveStrip.jsx';
import { MatchRoom } from './components/room/MatchRoom.jsx';
import { contestTitle, momentCopy } from './components/room/moments.js';

const VISIBLE_MOMENTS = 3;

export default function App() {
  // The match being followed. It keeps running while you play a duel.
  const [feed] = useState(createCurrentFeed);
  const { events, status } = useMatchFeed(feed);
  const sb = useMemo(() => scoreboard(events, feed.info), [events, feed]);

  // Moments: the trigger engine sees each new event once.
  const [triggers, setTriggers] = useState(() => ({ state: createTriggerState(), moments: [] }));
  const [dismissed, setDismissed] = useState([]);
  useEffect(() => {
    setTriggers((t) => {
      const r = stepTriggers(t.state, events, feed.history);
      return r.fired.length === 0 && r.state.processed === t.state.processed
        ? t
        : { state: r.state, moments: [...t.moments, ...r.fired] };
    });
  }, [events, feed]);
  const visibleMoments = triggers.moments
    .filter((m) => !dismissed.includes(m.id))
    .slice(-VISIBLE_MOMENTS)
    .reverse();
  const newest = triggers.moments.at(-1);
  const announce = newest ? `New moment: ${momentCopy(newest).title}` : '';

  const [screen, setScreen] = useState({ name: 'room' });
  // The AI's memory of the player, persisted in localStorage after every ball.
  const [model, setModel] = useState(() => loadModel());
  const [duelId, setDuelId] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    saveModel(model);
  }, [model]);

  const openSettings = () => setSettingsOpen(true);
  const toRoom = () => setScreen({ name: 'room' });
  const startDuel = (firstBatter, contest = null) => {
    setDuelId((n) => n + 1);
    setScreen({ name: 'duel', firstBatter, contest });
  };

  function onMoment(m) {
    if (m.type === 'matchup') setScreen({ name: 'contest', moment: m });
    else setScreen({ name: 'solo' });
  }

  function startContest(moment, playerSide) {
    const batter = shortName(moment.batter);
    const bowler = shortName(moment.bowler);
    startDuel(playerSide === 'batter' ? 'player' : 'ai', {
      moment,
      playerSide,
      framing: {
        title: contestTitle(moment),
        youName: playerSide === 'batter' ? batter : bowler,
        aiName: playerSide === 'batter' ? bowler : batter,
      },
    });
  }

  // The real contest, recomputed as the replay moves on.
  const contestMoment = screen.contest?.moment ?? screen.moment ?? null;
  const realContest = useMemo(() => {
    if (!contestMoment) return null;
    return {
      real: contestSummary(events, contestMoment.bowler, contestMoment.batter),
      finished: contestFinished(events, contestMoment.batter, contestMoment.innings),
    };
  }, [events, contestMoment]);

  return (
    <div className="app">
      {screen.name !== 'room' && <LiveStrip sb={sb} status={status} />}

      {screen.name === 'room' && (
        <MatchRoom
          feed={feed}
          info={feed.info}
          sb={sb}
          events={events}
          status={status}
          moments={visibleMoments}
          onMoment={onMoment}
          onDismiss={(m) => setDismissed((d) => [...d, m.id])}
          onSolo={() => setScreen({ name: 'solo' })}
          onOpenSettings={openSettings}
          announce={announce}
        />
      )}

      {screen.name === 'solo' && (
        <StartScreen model={model} onOpenSettings={openSettings} onBack={toRoom} onStart={(firstBatter) => startDuel(firstBatter)} />
      )}

      {screen.name === 'contest' && (
        <ContestSetup
          moment={screen.moment}
          real={realContest.real}
          onBack={toRoom}
          onStart={(side) => startContest(screen.moment, side)}
        />
      )}

      {screen.name === 'duel' && (
        <DuelScreen
          key={duelId}
          firstBatter={screen.firstBatter}
          framing={screen.contest?.framing ?? null}
          model={model}
          onModelChange={setModel}
          onComplete={({ match, reads }) => setScreen({ name: 'result', match, reads, contest: screen.contest })}
        />
      )}

      {screen.name === 'result' && (
        <ResultScreen
          match={screen.match}
          reads={screen.reads}
          contest={screen.contest ? { playerSide: screen.contest.playerSide, ...realContest } : null}
          onRematch={() => (screen.contest ? setScreen({ name: 'contest', moment: screen.contest.moment }) : setScreen({ name: 'solo' }))}
          onBack={toRoom}
          onOpenSettings={openSettings}
        />
      )}

      <SettingsSheet
        open={settingsOpen}
        model={model}
        onClose={() => setSettingsOpen(false)}
        onResetMemory={() => setModel(clearModel())}
      />
    </div>
  );
}
