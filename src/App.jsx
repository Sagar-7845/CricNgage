import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { clearModel, loadModel, saveModel } from './game/memoryStore.js';
import { addPoints, settleClaim } from './match/challenge.js';
import { shortName } from './match/cricsheet.js';
import { createCurrentFeed } from './match/currentMatch.js';
import { callReducer, createCallState, probabilities, verdictView } from './match/overCall.js';
import { batterSide, overInnings, roleFor } from './match/over.js';
import { loadPoints, loadTeam, savePoints, saveTeam } from './match/preferences.js';
import { scoreboard } from './match/stats.js';
import { createTriggerState, stepTriggers } from './match/triggers.js';
import { useMatchFeed } from './hooks/useMatchFeed.js';
import { DuelScreen } from './components/DuelScreen.jsx';
import { ResultScreen } from './components/ResultScreen.jsx';
import { SettingsSheet } from './components/SettingsSheet.jsx';
import { StartScreen } from './components/StartScreen.jsx';
import { LiveStrip } from './components/room/LiveStrip.jsx';
import { MatchRoom } from './components/room/MatchRoom.jsx';
import { CallVerdict } from './components/call/CallVerdict.jsx';
import { CallPrompt, NextOverCallSheet } from './components/room/NextOverCall.jsx';
import { OverResult } from './components/room/OverResult.jsx';
import { PlayOverSetup } from './components/room/PlayOverSetup.jsx';
import { TeamPicker } from './components/room/TeamPicker.jsx';
import { contestTitle, momentCopy } from './components/room/moments.js';

const VISIBLE_MOMENTS = 3;

export default function App() {
  // The match being followed. It keeps running while you play a duel.
  const [feed] = useState(createCurrentFeed);
  const { events, status } = useMatchFeed(feed);
  const sb = useMemo(() => scoreboard(events, feed.info), [events, feed]);

  // The team you back decides your role in "Play the over". Remembered.
  const [team, setTeam] = useState(() => loadTeam(feed.info.teams));
  const chooseTeam = (t) => {
    saveTeam(t);
    setTeam(t);
  };

  // Challenge points: running tally for you and your opponent, remembered.
  const [points, setPoints] = useState(() => loadPoints());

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
  const announce = newest ? `New moment: ${momentCopy(newest, { team }).title}` : '';

  const [screen, setScreen] = useState({ name: 'room' });

  // Next Over Call: a window opens at the end of each over, unless a Play the over duel is on.
  const callProbs = useMemo(() => (feed.overOutcomes ? probabilities(feed.overOutcomes) : null), [feed]);
  const [calls, dispatchCalls] = useReducer(callReducer, undefined, createCallState);
  // No call window or verdict pop-up while a duel is on: they would cut across the picks.
  const overDuelOn = screen.name === 'duel';
  const blockedRef = useRef(false);
  blockedRef.current = overDuelOn;
  useEffect(() => {
    if (!callProbs) return;
    dispatchCalls({ type: 'events', events, probs: callProbs, now: Date.now(), maxOvers: feed.info.overs, blocked: blockedRef.current });
  }, [events, feed, callProbs]);
  useEffect(() => {
    if (!overDuelOn) dispatchCalls({ type: 'clear-skipped' });
  }, [overDuelOn]);
  // The call is only fair at a pace you can follow: drop to 1x when a window opens.
  const windowId = calls.window?.id;
  useEffect(() => {
    if (windowId && feed.setSpeed) feed.setSpeed(1);
  }, [windowId, feed]);
  const chooseCall = useCallback((categoryId, choice) => dispatchCalls({ type: 'choose', category: categoryId, choice }), []);
  const expireCall = useCallback(() => dispatchCalls({ type: 'expire' }), []);
  const lockCalls = useCallback(() => dispatchCalls({ type: 'lock' }), []);

  // Verdict pop-up: shown once for each settled over, never during a duel.
  const [verdictSeen, setVerdictSeen] = useState(null);
  const latest = calls.history[0];
  const verdict = latest && latest.id !== verdictSeen && !overDuelOn ? verdictView(latest) : null;
  const dismissVerdict = useCallback(() => setVerdictSeen(latest?.id ?? null), [latest]);
  // The AI's memory of the player, persisted in localStorage after every ball.
  const [model, setModel] = useState(() => loadModel());
  const [duelId, setDuelId] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    saveModel(model);
  }, [model]);

  const openSettings = () => setSettingsOpen(true);
  const toRoom = () => setScreen({ name: 'room' });
  const startFriendly = (firstBatter) => {
    setDuelId((n) => n + 1);
    setScreen({ name: 'duel', firstBatter });
  };

  function onMoment(m) {
    if (m.type === 'matchup') setScreen({ name: 'setup', moment: m });
    else setScreen({ name: 'solo' });
  }

  /** Start the over duel: your role follows your team; the duel lasts the balls left in the real over. */
  function startOver(moment, challenge) {
    const role = roleFor(team, moment);
    const batter = shortName(moment.batter);
    const bowler = shortName(moment.bowler);
    setDuelId((n) => n + 1);
    setScreen({
      name: 'duel',
      firstBatter: batterSide(role),
      over: {
        moment,
        role,
        challenge,
        framing: {
          title: contestTitle(moment),
          youName: role === 'batter' ? batter : bowler,
          aiName: role === 'batter' ? bowler : batter,
        },
      },
    });
  }

  /** The duel is over: settle any agreed claim and award its points once. */
  function finishOver({ match }) {
    const { moment, role, challenge } = screen.over;
    let claimResult = null;
    if (challenge) {
      claimResult = settleClaim({
        hist: feed.overHistogram,
        kind: challenge.kind,
        n: challenge.final,
        balls: challenge.balls,
        runs: overInnings(match).runs,
      });
      const next = addPoints(points, claimResult.winner, claimResult.points);
      setPoints(next);
      savePoints(next);
    }
    setScreen({ name: 'over-result', match, moment, role, challenge, claimResult });
  }

  const needTeam = screen.name === 'room' && team === null;

  return (
    <div className="app">
      {screen.name !== 'room' && <LiveStrip sb={sb} status={status} />}
      <CallPrompt calls={calls} blocked={overDuelOn} />

      {needTeam && <TeamPicker info={feed.info} onPick={chooseTeam} />}

      {screen.name === 'room' && !needTeam && (
        <MatchRoom
          feed={feed}
          info={feed.info}
          sb={sb}
          events={events}
          status={status}
          team={team}
          onChangeTeam={() => chooseTeam(null)}
          moments={visibleMoments}
          onMoment={onMoment}
          onDismiss={(m) => setDismissed((d) => [...d, m.id])}
          onSolo={() => setScreen({ name: 'solo' })}
          onOpenSettings={openSettings}
          announce={announce}
          calls={calls}
          callProbs={callProbs}
        />
      )}

      {screen.name === 'solo' && (
        <StartScreen model={model} onOpenSettings={openSettings} onBack={toRoom} onStart={startFriendly} />
      )}

      {screen.name === 'setup' && (
        <PlayOverSetup
          moment={screen.moment}
          team={team ?? feed.info.teams[0]}
          events={events}
          hist={feed.overHistogram}
          onBack={toRoom}
          onStart={({ challenge }) => startOver(screen.moment, challenge)}
        />
      )}

      {screen.name === 'duel' && (
        <DuelScreen
          key={duelId}
          firstBatter={screen.firstBatter}
          framing={screen.over?.framing ?? null}
          format={screen.over ? 'over' : 'duel'}
          balls={screen.over?.moment.ballsRemaining}
          model={model}
          onModelChange={setModel}
          onComplete={({ match, reads }) =>
            screen.over ? finishOver({ match }) : setScreen({ name: 'result', match, reads })
          }
        />
      )}

      {screen.name === 'over-result' && (
        <OverResult
          duelMatch={screen.match}
          moment={screen.moment}
          role={screen.role}
          events={events}
          feed={feed}
          status={status}
          challenge={screen.challenge}
          claimResult={screen.claimResult}
          points={points}
          onAgain={() => setScreen({ name: 'setup', moment: screen.moment })}
          onBack={toRoom}
        />
      )}

      {screen.name === 'result' && (
        <ResultScreen
          match={screen.match}
          reads={screen.reads}
          onRematch={() => setScreen({ name: 'solo' })}
          onBack={toRoom}
          onOpenSettings={openSettings}
        />
      )}

      {callProbs && (
        <NextOverCallSheet calls={calls} probs={callProbs} onChoose={chooseCall} onLock={lockCalls} onExpire={expireCall} />
      )}
      <CallVerdict verdict={verdict} onDismiss={dismissVerdict} />

      <SettingsSheet
        open={settingsOpen}
        model={model}
        onClose={() => setSettingsOpen(false)}
        onResetMemory={() => setModel(clearModel())}
      />
    </div>
  );
}
