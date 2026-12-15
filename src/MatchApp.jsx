import { Suspense, lazy, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { clearModel, loadModel, saveModel } from './game/memoryStore.js';
import { addPoints, settleClaim } from './match/challenge.js';
import { shortName } from './match/cricsheet.js';
import { createCurrentFeed, createDemoFeed } from './match/currentMatch.js';
import { lastBallIndex, markers as timelineMarkers, overEnd, stageAt, stagePositions, tourMatchup } from './demo/stages.js';
import { allReviews } from './match/drs.js';
import { captainReducer, createCaptainState, deathVerdict, opensCaptain, verdictView as captainVerdict } from './match/captain.js';
import { captainModel, reviewData, simulatedReviews } from './match/currentMatch.js';
import { useReviews } from './hooks/useReviews.js';
import { DrsCallSheet, ThirdUmpire } from './components/room/DrsCall.jsx';
import { CaptainCallSheet } from './components/room/CaptainCall.jsx';
import { DeathOverSheet } from './components/room/DeathOver.jsx';
import { TOUR, TOUR_DEFAULTS } from './demo/tour.js';
import { CoachMark } from './components/demo/CoachMark.jsx';
import { DemoBar } from './components/demo/DemoBar.jsx';
import { createMilestoneState, milestoneReducer } from './match/milestones.js';
import { windowKind } from './match/phases.js';
import { loadPrematch, savePrematch } from './match/prematch.js';
import { bigMoments, starSummary } from './match/starPicks.js';
import { settleToss, tossVerdict } from './match/toss.js';
import { WINDOW_SECONDS, callReducer, createCallState, overOutcome, probabilities, tallyCalls, verdictView } from './match/overCall.js';
import { batterSide, overInnings, realOver, roleFor, settleOver } from './match/over.js';
import { loadPoints, loadTeam, savePoints, saveTeam, teamCode, teamSlug } from './match/preferences.js';
import { scoreboard } from './match/stats.js';
import { createTriggerState, stepTriggers } from './match/triggers.js';
import { useMatchFeed } from './hooks/useMatchFeed.js';
import { useLedger } from './points/useLedger.js';
import { PointsSummary } from './components/PointsSummary.jsx';
import { DuelScreen } from './components/DuelScreen.jsx';
import { ResultScreen } from './components/ResultScreen.jsx';
import { SettingsSheet } from './components/SettingsSheet.jsx';
import { StartScreen } from './components/StartScreen.jsx';
import { LiveStrip } from './components/room/LiveStrip.jsx';
import { AppShell } from './layout/AppShell.jsx';
import { PlayerProvider } from './components/avatars/PlayerContext.jsx';
import { StadiumBackdrop } from './components/stadium/StadiumBackdrop.jsx';
import { useMatchEffects } from './components/stadium/useMatchEffects.js';
import { ScoreBug } from './components/pages/ScoreBug.jsx';
import { useFx } from './fx/fx.js';
import { pickOverlay } from './overlays/manager.js';
import { OverlayContext } from './overlays/OverlayContext.jsx';
import { useBanners } from './overlays/useBanners.js';
import { Banner } from './components/broadcast/Banner.jsx';
import { LockStamp } from './components/call/LockStamp.jsx';
import { SoundToggle } from './components/SoundToggle.jsx';
import { useCrowd } from './components/stadium/useCrowd.js';
import { MomentumRibbon } from './components/pages/MomentumRibbon.jsx';
import { momentum } from './match/momentum.js';
import { tension } from './match/tension.js';
import { useDelayedFeed } from './hooks/useDelayedFeed.js';
import { useCatchup } from './components/catchup/useCatchup.js';
import { CatchUpPrompt } from './components/catchup/CatchUpPrompt.jsx';
const StoryPlayer = lazy(() => import('./components/catchup/StoryPlayer.jsx').then((m) => ({ default: m.StoryPlayer })));
import { MomentsPage } from './components/pages/MomentsPage.jsx';
import { useBreakpoint } from './layout/useBreakpoint.js';
import { usePage } from './layout/usePage.js';
import { useRivalryTheme } from './theme/useRivalryTheme.js';
import { MatchCentre, ScoreColumn } from './components/pages/MatchCentre.jsx';
import { MatchTimeline } from './components/pages/KeyEvents.jsx';
import { PlayPage } from './components/pages/PlayPage.jsx';
import { CallsPage } from './components/pages/CallsPage.jsx';
import { RoomPage } from './components/pages/RoomPage.jsx';
import { CollapsiblePanel, SidePanel } from './components/pages/SidePanel.jsx';
import { IconCalls, IconHome, IconMatch, IconMoments, IconPlay, IconRoom, IconTicket } from './components/icons.jsx';
import { CallVerdict } from './components/call/CallVerdict.jsx';
import { CallPrompt, NextOverCallSheet } from './components/room/NextOverCall.jsx';
import { OverResult } from './components/room/OverResult.jsx';
import { PlayOverSetup } from './components/room/PlayOverSetup.jsx';
import { TeamPicker } from './components/room/TeamPicker.jsx';
import { CallsLog } from './components/room/NextOverCall.jsx';
import { ReviewTakenButton } from './components/room/ReviewTaken.jsx';
import { MilestoneCallSheet, MilestoneLog } from './components/room/MilestoneCall.jsx';
import { PreMatch, TossLine } from './components/prematch/PreMatch.jsx';
import { StarStrip } from './components/prematch/StarStrip.jsx';
import { createRoomChallenge, roleIn, settleRoomChallenge } from './rooms/roomChallenge.js';
import { overPoints } from './rooms/scores.js';
import { unreadCount } from './rooms/chat.js';
import { ChallengeSheet, pendingChallenge } from './components/rooms/ChallengeSheet.jsx';
import { FinalStandings } from './components/rooms/LeaderboardTab.jsx';
import { RoomDuelScreen } from './components/rooms/RoomDuelScreen.jsx';
import { RoomPanel } from './components/rooms/RoomPanel.jsx';
import { DemoRoomPanel } from './components/rooms/DemoRoomPanel.jsx';
import { RoomsPanel } from './components/rooms/RoomEntry.jsx';
import { apiEnabled } from './api/config.js';
import { Skeleton } from './components/experiences/Skeleton.jsx';
import { contestTitle, momentCopy } from './components/room/moments.js';

const VISIBLE_MOMENTS = 3;
// The booking screens load only when the tab is opened (and only exist when a server is set).
const ExperiencesPage = lazy(() => import('./components/experiences/ExperiencesPage.jsx'));
// The profile chip: live app with a server only (never in the Demo Tour), loaded with it.
const ProfileChip = lazy(() => import('./components/profile/ProfileChip.jsx').then((m) => ({ default: m.ProfileChip })));

/**
 * The match companion. `session` is null when playing solo; in a room it is the room (see
 * rooms/useRoom.js) and the feed, team and points all come from it. `rooms` carries the
 * create, join and leave actions from the app root.
 */
export default function MatchApp({ session = null, rooms = null, demo = null }) {
  // The match being followed. It keeps running while you play a duel.
  const [feed] = useState(() => session?.feed ?? (demo ? createDemoFeed() : createCurrentFeed()));
  const { events: feedEvents, status } = useMatchFeed(feed);
  // Every feature records its points here; totals, breakdown and the leaderboard are derived from it.
  const ledger = useLedger({ session, events: feedEvents });
  const record = ledger.record;
  const [epoch, setEpoch] = useState(0); // bumps when the Demo Tour jumps, so the engines re-read the log
  const blockedRef = useRef(false);
  // DRS Call. In Live Match only reviews from the real feed count; the Demo Tour can add simulated ones (one switch).
  const [simOn, setSimOn] = useState(true);
  const simulated = Boolean(demo) && simOn;
  const setBotSimulated = session?.setSimulated;
  useEffect(() => {
    setBotSimulated?.(simulated); // the Demo room's bots follow the same switch
  }, [setBotSimulated, simulated]);
  const reviews = useReviews({ feed, feedEvents, status, session, simulated, overlay: simulatedReviews, data: reviewData, blockedRef, epoch, record });
  const { drs, dispatch: dispatchDrs } = reviews;
  // The reviewed ball stays off the scoreboard (and every engine) until the third umpire has decided.
  const events = reviews.events;
  const sb = useMemo(() => scoreboard(events, feed.info), [events, feed]);

  // The team you back decides your role in "Play the over". Remembered.
  const [soloTeam, setTeam] = useState(() => loadTeam(feed.info.teams) ?? (demo ? feed.info.teams[1] : null));
  const team = session ? session.team : soloTeam;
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
  }, [events, feed, epoch]);
  const visibleMoments = triggers.moments
    .filter((m) => !dismissed.includes(m.id))
    .slice(-VISIBLE_MOMENTS)
    .reverse();
  // The Demo room: one bot sends the reviewer a Challenge during the middle overs.
  const botChallenge = session?.botChallenge;
  useEffect(() => {
    if (!botChallenge) return;
    const last = [...events].reverse().find((e) => e.type === 'ball');
    const middle = last && last.over >= 6 && last.over < 15;
    const m = triggers.moments.find((x) => x.type === 'matchup');
    if (m && middle) botChallenge(m);
  }, [triggers.moments, events, botChallenge]);
  const newest = triggers.moments.at(-1);
  const announce = newest ? `New moment: ${momentCopy(newest, { team }).title}` : '';

  const [screen, setScreen] = useState({ name: 'room' });

  // Next Over Call: a window opens at the end of each over, unless a Play the over duel is on.
  const callProbs = useMemo(() => (feed.overOutcomes ? probabilities(feed.overOutcomes) : null), [feed]);
  // Each window's odds come from its own context: phase, wickets fallen and innings.
  const probsFor = useCallback((ctx) => probabilities(feed.overOutcomes, ctx), [feed]);
  const [calls, dispatchCalls] = useReducer(callReducer, undefined, createCallState);
  // Milestone Call: the middle overs' version, every 3 overs (see match/phases.js).
  const [milestones, dispatchMilestones] = useReducer(milestoneReducer, undefined, createMilestoneState);
  // Captain's Call: fans of the bowling side choose the next over's bowler in overs 16 to 20 (Next Over Call is for the batting side).
  const [captain, dispatchCaptain] = useReducer(captainReducer, undefined, createCaptainState);
  // No call window or verdict pop-up while a duel is on: they would cut across the picks.
  const overDuelOn = screen.name === 'duel' || screen.name === 'room-duel';
  blockedRef.current = overDuelOn;
  useEffect(() => {
    if (!callProbs) return;
    // In a room the window opens at the shared moment the over ended, so every phone agrees.
    let now = Date.now();
    if (session) {
      const emitted = feed.emittedAt(events.length);
      if (emitted !== null) now = emitted - (feed.serverNow() - Date.now());
    }
    const fresh = Date.now() - now < (WINDOW_SECONDS - 2) * 1000;
    const shared = { events, now, maxOvers: feed.info.overs, blocked: blockedRef.current, fresh };
    dispatchCalls({ type: 'events', ...shared, probs: probsFor, opensBefore: (n) => windowKind(n) === 'over' });
    dispatchCaptain({ type: 'events', ...shared, info: feed.info, model: captainModel, squadOf: (t) => feed.info.players?.[t] ?? [], opensBefore: (n, innings) => opensCaptain(n, innings, team, events) });
    if (feed.milestoneData) dispatchMilestones({ type: 'events', ...shared, data: feed.milestoneData, opensBefore: (n) => windowKind(n) === 'milestone' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, feed, callProbs, epoch, team]);
  useEffect(() => {
    if (!overDuelOn) {
      dispatchCaptain({ type: 'clear-skipped' });
      dispatchCalls({ type: 'clear-skipped' });
      dispatchMilestones({ type: 'clear-skipped' });
    }
  }, [overDuelOn]);
  // The call is only fair at a pace you can follow: drop to 1x when a window opens.
  const windowId = calls.window?.id ?? milestones.window?.id ?? captain.window?.id;
  useEffect(() => {
    if (windowId && feed.setSpeed) feed.setSpeed(1); // in a room only the host's call counts
  }, [windowId, feed]);

  // In a room: share your locked calls, and put what you earn on the room leaderboard.
  const written = useRef(new Set());
  useEffect(() => {
    if (!session) return;
    for (const p of calls.pending) {
      if (written.current.has(p.id)) continue;
      written.current.add(p.id);
      session.writeCalls(p.id, p.calls, p.lockAt);
    }
  }, [calls.pending, session]);
  const writtenMilestones = useRef(new Set());
  useEffect(() => {
    if (!session?.writeMilestones) return;
    const locked = milestones.live.filter((c) => !writtenMilestones.current.has(`${c.windowId}:${c.id}`));
    if (locked.length === 0) return;
    locked.forEach((c) => writtenMilestones.current.add(`${c.windowId}:${c.id}`));
    session.writeMilestones(locked);
  }, [milestones.live, session]);
  const awardedCalls = useRef(new Set());
  useEffect(() => {
    for (const h of calls.history) {
      if (awardedCalls.current.has(h.id)) continue;
      awardedCalls.current.add(h.id);
      record('call', h.id, h.points, `Over ${h.over + 1} calls`);
    }
  }, [calls.history, record]);
  const awardedMilestones = useRef(new Set());
  useEffect(() => {
    for (const h of milestones.history) {
      if (awardedMilestones.current.has(h.id)) continue;
      awardedMilestones.current.add(h.id);
      record('milestone', h.id, h.total, 'Milestone Call');
    }
  }, [milestones.history, record]);
  const awardedCaptain = useRef(new Set());
  useEffect(() => {
    for (const h of captain.history) {
      if (awardedCaptain.current.has(h.id)) continue;
      awardedCaptain.current.add(h.id);
      record('captain', h.id, h.points, `Captain's Call, over ${h.completed + 1}`);
    }
  }, [captain.history, record]);
  const chooseCaptain = useCallback((name) => dispatchCaptain({ type: 'choose', name }), []);
  const lockCaptain = useCallback(() => dispatchCaptain({ type: 'lock' }), []);
  const deathOpen = Boolean(calls.window && captain.window); // overs 16 to 20 for the bowling side: one sheet for both calls
  const chooseMilestone = useCallback((call, choice) => dispatchMilestones({ type: 'choose', call, choice }), []);
  const expireMilestone = useCallback(() => dispatchMilestones({ type: 'expire' }), []);
  const lockMilestones = useCallback(() => dispatchMilestones({ type: 'lock' }), []);
  const chooseCall = useCallback((categoryId, choice) => dispatchCalls({ type: 'choose', category: categoryId, choice }), []);
  const expireCall = useCallback(() => dispatchCalls({ type: 'expire' }), []);
  const lockCalls = useCallback(() => dispatchCalls({ type: 'lock' }), []);
  const lockDeath = useCallback(() => {
    dispatchCalls({ type: 'lock' });
    dispatchCaptain({ type: 'lock' });
  }, []);

  // Verdict pop-up: shown once for each settled over, never during a duel.
  const [seenVerdicts, setSeenVerdicts] = useState([]);
  const latest = calls.history[0];
  const crowd = session && latest ? session.crowdFor?.(latest) ?? tallyCalls(session.calls?.[latest.id], overOutcome(events, latest.innings, latest.over), latest.kind) : null;
  // Toss Call, settled once the match starts.
  const started = events.length > 0 || status.playing;
  const [pre, setPre] = useState(() => (session ? loadPrematch(session.code) : loadPrematch('solo')));
  const changePre = (patch) => {
    const next = { ...pre, ...patch };
    setPre(next);
    savePrematch(session ? session.code : 'solo', next);
  };
  const realToss = feed.info.toss;
  const tossSettled = useMemo(
    () => (started && realToss && feed.tossData && (pre.toss.winner || pre.toss.decision) ? settleToss(pre.toss, realToss, feed.tossData) : null),
    [started, realToss, feed, pre.toss],
  );
  const awardedToss = useRef(new Set());
  useEffect(() => {
    if (!tossSettled) return;
    for (const v of tossSettled.verdicts) {
      if (awardedToss.current.has(v.category)) continue;
      awardedToss.current.add(v.category);
      record('toss', v.category, v.points, 'Toss Call', { card: session && v.correct ? `${session.identity.nickname} called the ${v.category === 'winner' ? 'toss' : 'toss decision'} (+${v.points})` : null });
    }
  }, [tossSettled, record, session]);
  // One pop-up at a time: the toss, then milestone calls as they are decided, then the over's calls.
  const candidates = [
    tossSettled && tossSettled.verdicts.length > 0 ? tossVerdict(tossSettled, realToss) : null,
    ...[...milestones.history].reverse(),
    ...[...reviews.verdicts].reverse(),
    ...[...captain.history].reverse().map((h) => {
      const c = calls.history.find((x) => x.innings === h.innings && x.over === h.completed);
      return c ? deathVerdict(h, c, c === latest ? crowd : null) : captainVerdict(h);
    }),
    latest && !captain.history.some((h) => h.innings === latest.innings && h.completed === latest.over) ? verdictView(latest, crowd) : null,
  ].filter(Boolean);
  // In the Demo room, the bots' results fill in "how many in the room got it right" for every call feature.
  const withCrowd = (v) => {
    if (!v || !session?.crowd) return v;
    const found = (r) => session.crowd[r.key] ?? session.crowd[`${v.id}:${r.key}`] ?? session.crowd[`captain-${v.id.replace('death-', '')}:${r.key}`] ?? null;
    return { ...v, rows: v.rows.map((r) => ({ ...r, crowd: r.crowd ?? found(r) })) };
  };
  const verdict = overDuelOn ? null : withCrowd(candidates.find((v) => !seenVerdicts.includes(v.id)) ?? null);
  const dismissVerdict = useCallback(() => setSeenVerdicts((s) => (verdict ? [...s, verdict.id] : s)), [verdict]);

  // Star Picks: live points from the feed. In a room they go on the leaderboard and big moments in the chat.
  const star = useMemo(() => starSummary(pre.star, events), [pre.star, events]);
  useEffect(() => {
    if (started) record('star', 'total', star.total, 'Star Picks', { running: true });
  }, [started, star.total, record]);
  const starSeen = useRef(null);
  useEffect(() => {
    if (starSeen.current === null) {
      starSeen.current = events.length;
      return;
    }
    const fresh = events.slice(starSeen.current);
    starSeen.current = events.length;
    if (!session || fresh.length === 0) return;
    for (const c of bigMoments(pre.star, fresh)) {
      const when = feed.emittedAt(c.seq + 1) ?? feed.serverNow();
      if (feed.serverNow() - when > 15000) continue;
      session.postGameCard(`sp-${session.me}-${c.key}`, `${session.demo ? 'Your' : `${session.identity.nickname}'s`} ${c.text}`, when);
    }
  }, [events, pre.star, session, feed]);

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
        key: `${moment.id}_${duelId + 1}`,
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
    const { moment, role, challenge, key } = screen.over;
    let claimResult = null;
    if (challenge) {
      claimResult = settleClaim({
        hist: feed.overHistogram,
        kind: challenge.kind,
        n: challenge.final,
        balls: challenge.balls,
        runs: overInnings(match).runs,
      });
      // The winner's points go in the ledger (the AI has no entry).
      if (claimResult.winner === 'you') {
        record('challenge', key, claimResult.points, 'Challenge vs the AI', { card: session ? `${session.identity.nickname} beat the AI in a challenge (+${claimResult.points})` : null });
      }
      if (!session) {
        const next = addPoints(points, claimResult.winner, claimResult.points);
        setPoints(next);
        savePoints(next);
      }
    }
    setScreen({ name: 'over-result', match, moment, role, challenge, claimResult, key });
  }

  // A two-player challenge duel is over: settle the claim; every phone credits the winner once.
  function settleRoomDuel(ch, ds) {
    const runs = overInnings(ds.match).runs;
    const r = settleRoomChallenge(ch, feed.overHistogram, runs);
    const winnerName = r.winnerId === ch.from ? ch.fromName : ch.toName;
    const loserName = r.winnerId === ch.from ? ch.toName : ch.fromName;
    record('challenge', ch.id, r.points, `Challenge vs ${loserName}`, {
      playerId: r.winnerId,
      card: `${winnerName} won the challenge against ${loserName} (+${r.points})`,
    });
    return r;
  }

  function finishRoomDuel(ch, ds) {
    const r = settleRoomChallenge(ch, feed.overHistogram, overInnings(ds.match).runs);
    const meId = session.me;
    const opponentName = meId === ch.from ? ch.toName : ch.fromName;
    setScreen({
      name: 'over-result',
      match: ds.match,
      moment: ch.moment,
      role: roleIn(ch, meId),
      challenge: { kind: ch.kind, final: ch.final, balls: ch.balls, opponentName },
      claimResult: { met: r.met, winner: r.winnerId === meId ? 'you' : 'opponent', share: r.share, points: r.points },
      key: `${ch.id}`,
    });
  }

  // Play the over in a room: your verdict against the real over earns points, once.
  const awardedOvers = useRef(new Set());
  useEffect(() => {
    if (screen.name !== 'over-result' || awardedOvers.current.has(screen.key)) return;
    const real = realOver(events, screen.moment);
    if (!real.finished) return;
    awardedOvers.current.add(screen.key);
    const { result } = settleOver(screen.role, overInnings(screen.match), real);
    record('over', screen.key, overPoints(result), `Play the over: ${shortName(screen.moment.bowler)} vs ${shortName(screen.moment.batter)}`, {
      card: session ? `${session.identity.nickname} ${result === 'win' ? 'beat' : 'matched'} the real over (+${overPoints(result)})` : null,
    });
  }, [events, screen, session, record]);

  // Room challenges: sending one, answering one, and which one needs you now.
  const [dismissedChallenges, setDismissedChallenges] = useState([]);
  const playingId = screen.name === 'room-duel' ? screen.cid : null;
  const pending = session ? pendingChallenge(session.challenges, session.me, dismissedChallenges, playingId) : null;
  const dismissChallenge = () => pending && setDismissedChallenges((d) => [...d, `${pending.ch.id}:${pending.ch.stage}`]);
  const roomChallenge = (moment) => {
    if (!session) return null;
    const mine = roleFor(session.team, moment);
    const sent = Object.values(session.challenges ?? {}).find(
      (c) => c && c.from === session.me && c.moment?.id === moment.id && (c.stage === 'proposed' || c.stage === 'countered'),
    );
    return {
      eligible: session.members.filter((m) => m.online && m.team !== session.team && m.id !== session.me),
      sent: sent ?? null,
      send: async (to, n) => {
        const id = await session.challengeApi.newId();
        await session.challengeApi.propose(
          createRoomChallenge({
            id,
            from: { id: session.me, nickname: session.identity.nickname, team: session.team },
            to,
            moment,
            fromRole: mine,
            n,
            now: Date.now(),
          }),
        );
      },
      cancelSent: (ch) => session.challengeApi.act(ch.id, { type: 'cancel' }),
    };
  };

  // ----- Demo Tour: stages, timeline markers, jumping and the guided tour -----
  const reviewList = useMemo(() => (demo ? allReviews(feed.source, { overlay: simulatedReviews, simulated }) : []), [demo, feed, simulated]);
  const timeline = useMemo(() => (demo ? timelineMarkers(feed.source, feed.history, reviewList) : []), [demo, feed, reviewList]);
  const stages = useMemo(() => (demo ? stagePositions(feed.source, timeline) : []), [demo, feed, timeline]);
  const currentStage = demo ? stageAt(events, status.position, stages, feed.info) : null;
  const [tourStep, setTourStep] = useState(demo ? 0 : null);

  /** Jump to a position: the feed lands on a ball boundary and every engine rebuilds from the log up to there. */
  const jumpTo = useCallback(
    (position) => {
      feed.seek(position);
      const log = feed.getSnapshot().events;
      const q = lastBallIndex(log); // re-read the last ball, so whatever is due at this position opens
      dispatchCalls({ type: 'reset', processed: q, events: log, probs: probsFor });
      dispatchMilestones({ type: 'reset', processed: q, events: log });
      dispatchCaptain({ type: 'reset', processed: q, events: log, model: captainModel, info: feed.info });
      dispatchDrs({ type: 'reset', processed: q });
      setTriggers({ state: stepTriggers(createTriggerState(), log.slice(0, q), feed.history).state, moments: [] });
      setDismissed([]);
      setScreen({ name: 'room' });
      setEpoch((n) => n + 1);
    },
    [feed, probsFor],
  );
  const jumpToStage = (id) => {
    const s = stages.find((x) => x.id === id);
    if (s) jumpTo(s.position);
  };

  function goStep(i) {
    const step = TOUR[i];
    if (i >= 2 && (!pre.toss.winner || !pre.toss.decision || !pre.star.captain || !pre.star.vice)) {
      // Leaving the pre-match: fill whatever was left empty so the later steps have something to show.
      changePre({
        toss: { winner: pre.toss.winner ?? TOUR_DEFAULTS.toss.winner, decision: pre.toss.decision ?? TOUR_DEFAULTS.toss.decision },
        star: { captain: pre.star.captain ?? TOUR_DEFAULTS.star.captain, vice: pre.star.vice ?? TOUR_DEFAULTS.star.vice },
      });
    }
    setTourStep(i);
    setPage(step.tab ?? 'match');
    if (step.action === 'joinlate') joinLate();
    else if (step.stage === 'matchup') {
      const m = tourMatchup(timeline);
      if (m) jumpTo(m.position);
    } else if (step.stage) jumpToStage(step.stage);
  }
  // Catch-up Moments: the prompt, the story and the captions. Moments come from the balls shown so far.
  const memberName = useCallback((id) => (session ? session.members.find((m) => m.id === id)?.nickname ?? 'Player' : 'You'), [session?.members]); // eslint-disable-line react-hooks/exhaustive-deps
  const momentReviews = useMemo(() => allReviews(events, { overlay: simulatedReviews, simulated }), [events, simulated]);
  const catchup = useCatchup({
    events,
    info: feed.info,
    enabled: screen.name === 'room' && team !== null,
    autoJoin: !demo, // the Demo Tour jumps around on purpose; its "Join late" button asks for the prompt
    model: captainModel,
    reviews: momentReviews,
    entries: ledger.entries,
    nameOf: memberName,
    matchTitle: feed.info.teams.map(teamCode).join(' v '),
  });
  // "Score may be delayed", and one Catch-up prompt (not a flood of celebrations) when updates resume in a burst.
  const scoreDelayed = useDelayedFeed({ eventCount: feedEvents.length, status, enabled: screen.name === 'room' && !demo, onBurst: catchup.ask });
  /** Demo Tour: arrive at over 12 as if joining late, then offer the catch-up. */
  const joinLate = () => {
    const position = Math.min(feed.source.length, overEnd(feed.source, 1, 11) + 1);
    jumpTo(position);
    setPage('match');
    catchup.ask(-1, position);
  };
  const nextStep = () => (tourStep + 1 < TOUR.length ? goStep(tourStep + 1) : setTourStep(null));
  useEffect(() => {
    if (tourStep === null) return;
    const id = { toss: 'toss-h', star: 'star-h' }[TOUR[tourStep].id];
    if (id) document.getElementById(id)?.scrollIntoView?.({ block: 'center' });
  }, [tourStep]);
  const onResult = demo && (currentStage === 'result' || TOUR[tourStep ?? 0]?.id === 'breakdown');
  const demoBar = demo ? (
    <DemoBar
      stages={stages}
      current={currentStage}
      onStage={(id) => jumpToStage(id)}
      markers={timeline}
      total={status.total}
      position={status.position}
      onSeek={jumpTo}
      readout={sb.started ? `${sb.battingTeam} ${sb.runs} for ${sb.wickets}, ${sb.overs} overs` : 'Before the first ball'}
      tourOn={tourStep !== null}
      onTour={() => (tourStep === null ? goStep(0) : setTourStep(null))}
      onJoinLate={joinLate}
      onRestart={demo.onRestart}
      onExit={demo.onExit}
      simulated={simOn}
      onSimulated={() => setSimOn((v) => !v)}
    />
  ) : null;

  // Pages: Match centre, Play, Calls and Room (the URL hash keeps them, so back works).
  const bp = useBreakpoint();
  const [page, setPage] = usePage('match');
  useRivalryTheme(feed.info.teams, team);
  const fx = useFx();
  const stage = useMatchEffects(events, { started });
  const mom = useMemo(() => momentum(events, feed.info, captainModel), [events, feed]);
  useCrowd(events, tension(sb, mom), { quiet: overDuelOn });
  const banners = useBanners(events, !fx.effectsOff && screen.name === 'room');
  const coachWanted = Boolean(demo && tourStep !== null && screen.name === 'room');
  // One overlay at a time: DRS, death-over sheet, call sheets, broadcast banner, verdict, coach mark.
  const shown = pickOverlay({
    drs: Boolean(drs.current),
    death: deathOpen,
    call: Boolean(calls.window || milestones.window || captain.window),
    story: Boolean(catchup.prompt || catchup.story),
    banner: Boolean(banners.head),
    verdict: Boolean(verdict),
    coach: coachWanted,
  });
  const [readTs, setReadTs] = useState(() => (session ? session.feed.serverNow() : 0));
  const markRead = useCallback((ts) => setReadTs((r) => Math.max(r, ts)), []);
  // The chat marks messages read while it is on screen, so this is zero then.
  const unread = session ? unreadCount(session.messages, readTs, session.me) : 0;
  const matchOver = events.some((e) => e.type === 'match-end');
  const [finalOpen, setFinalOpen] = useState(false);
  useEffect(() => {
    if (session && matchOver) setFinalOpen(true);
  }, [session, matchOver]);
  const openNow = Boolean(calls.window || milestones.window || captain.window || drs.current);

  const roomsEntry = session || demo ? null : <RoomsPanel available={rooms.available} onCreate={rooms.onCreate} onJoin={rooms.onJoin} />;
  const needTeam = screen.name === 'room' && team === null && !session && !demo;
  const inShell = screen.name === 'room' && !needTeam;
  const homeAction = demo ? demo.onExit : session ? null : rooms?.onHome;
  const chatInPanel = bp !== 'narrow';

  return (
    <PlayerProvider events={events} info={feed.info}>
    <OverlayContext.Provider value={{ shown }}>
    <div className={`app${fx.effectsOff ? ' reduce-fx' : ''}`}>
      <StadiumBackdrop effect={stage.effect} lit={stage.lit} dim={Boolean(drs.current)} still={fx.motionOff} />
      <div id="fx-behind" className="fx-behind" aria-hidden="true" />
      {screen.name !== 'room' && <LiveStrip sb={sb} status={status} />}
      <CallPrompt calls={{ skipped: calls.skipped ?? milestones.skipped ?? captain.skipped ?? drs.skipped }} blocked={overDuelOn} />

      {needTeam && <TeamPicker info={feed.info} onPick={chooseTeam} />}

      {inShell && (
        <AppShell
          bp={bp}
          page={page}
          onPage={setPage}
          title={{ match: 'Match centre', play: 'Play', moments: 'Moments', calls: 'Calls', room: session?.demo ? 'Demo room' : 'Room', experiences: 'Experiences' }[page]}
          onSettings={openSettings}
          banner={demoBar}
          bug={bp !== 'wide' ? <ScoreBug sb={sb} status={status} delayed={scoreDelayed} /> : null}
          nav={[
            ...(homeAction ? [{ id: 'home', label: 'Home', icon: <IconHome />, onClick: homeAction }] : []),
            { id: 'match', label: 'Match', icon: <IconMatch />, badge: openNow, badgeLabel: 'A call is open' },
            { id: 'play', label: 'Play', icon: <IconPlay /> },
            { id: 'moments', label: 'Moments', icon: <IconMoments /> },
            { id: 'calls', label: 'Calls', icon: <IconCalls /> },
            { id: 'room', label: 'Room', icon: <IconRoom />, badge: unread, badgeLabel: `${unread} unread` },
            ...(apiEnabled ? [{ id: 'experiences', label: 'Experiences', icon: <IconTicket /> }] : []),
          ]}
          account={
            apiEnabled && !demo ? (
              <Suspense fallback={null}>
                <ProfileChip
                  matchPoints={ledger.total}
                  room={session ? { code: session.code, isHost: session.isHost, leave: rooms.onLeave } : null}
                  onTickets={() => setPage('experiences')}
                />
              </Suspense>
            ) : null
          }
          headerExtra={
            <>
            {fx.lowData && <span className="lowdata-pill" title="Low-data mode is on (Settings)">Low data</span>}
            {bp === 'wide' && scoreDelayed && <span className="bug__late">Score may be delayed</span>}
            <SoundToggle />
            <p className="backing" data-team={teamSlug(team)}>
              <span className="team-dot" aria-hidden="true" />
              <span><span className="backing__lead">You back </span><strong>{teamCode(team)}</strong></span>
              {!session && <button type="button" className="backing__change" onClick={() => chooseTeam(null)}>Change</button>}
            </p>
            </>
          }
          left={
            bp === 'wide' ? (
              <ScoreColumn info={feed.info} sb={sb} calls={calls} callProbs={callProbs} milestones={feed.milestoneData ? milestones : null} tossLine={started ? <TossLine real={realToss} settled={tossSettled} /> : null} starStrip={started && (star.captain || star.vice) ? <StarStrip summary={star} /> : null}>
                <MatchTimeline events={events} status={status} />
              </ScoreColumn>
            ) : null
          }
          right={bp === 'wide' ? <SidePanel room={session} onRead={markRead} empty={roomsEntry} /> : null}
          aside={bp === 'mid' ? <CollapsiblePanel unread={unread}>{() => <SidePanel room={session} onRead={markRead} empty={roomsEntry} />}</CollapsiblePanel> : null}
          footer={
            <p className="shell__credit">
              Ball-by-ball data from <a href="https://cricsheet.org" target="_blank" rel="noreferrer">Cricsheet</a>, ODC-By 1.0.
            </p>
          }
        >
          {page === 'match' && (
            <MatchCentre
              feed={feed}
              info={feed.info}
              sb={sb}
              events={events}
              status={status}
              team={team}
              calls={calls}
              callProbs={callProbs}
              milestones={feed.milestoneData ? milestones : null}
              extraLock={Boolean(drs.current)}
              reviewButton={reviews.fan ? <ReviewTakenButton fan={reviews.fan} /> : null}
              showScore={bp !== 'wide'}
              ribbon={mom ? <MomentumRibbon m={mom} /> : null}
              moments={visibleMoments}
              onMoment={onMoment}
              onDismiss={(m) => setDismissed((d) => [...d, m.id])}
              onPlayPage={() => setPage('play')}
              announce={announce}
              prematch={
                started || !feed.tossData ? null : (
                  <PreMatch
                    info={feed.info}
                    tossData={feed.tossData}
                    toss={pre.toss}
                    star={pre.star}
                    onToss={(toss) => changePre({ toss })}
                    onStar={(star) => changePre({ star })}
                    room={session ? { createdAt: session.createdAt, isHost: session.isHost, now: feed.serverNow } : null}
                    onStart={() => feed.play()}
                  />
                )
              }
              tossLine={started ? <TossLine real={realToss} settled={tossSettled} /> : null}
              starStrip={started && (star.captain || star.vice) ? <StarStrip summary={star} /> : null}
            />
          )}
          {page === 'play' && (
            <PlayPage moments={visibleMoments} team={team} events={events} onMoment={onMoment} onDismiss={(m) => setDismissed((d) => [...d, m.id])} onSolo={() => setScreen({ name: 'solo' })} />
          )}
          {page === 'moments' && <MomentsPage moments={catchup.all} captionOf={catchup.captionOf} onOpen={catchup.openFrom} />}
          {page === 'experiences' && (
            <Suspense fallback={<Skeleton />}>
              {/* the display name question belongs with the profile chip: live app only, never the Demo Tour */}
              <ExperiencesPage askName={!demo} />
            </Suspense>
          )}
          {page === 'calls' && <CallsPage ledger={ledger} calls={calls} milestones={feed.milestoneData ? milestones : null} openNow={openNow} rankNote={apiEnabled && !demo} />}
          {page === 'room' && (
            <RoomPage
              room={session}
              onRead={markRead}
              matchOver={matchOver}
              chatInPanel={chatInPanel}
              members={session ? (session.demo ? <DemoRoomPanel room={session} invite={demo?.invite} /> : <RoomPanel room={session} onLeave={rooms.onLeave} />) : null}
              solo={bp === 'narrow' ? roomsEntry : (
                <section className="group" aria-labelledby="rm-h">
                  <h2 id="rm-h" className="group__title">Watch with friends</h2>
                  <ul className="bullets">
                    <li>Everyone sees the same ball</li>
                    <li>Chat and a shared leaderboard</li>
                    <li>Create or join a room in the side panel</li>
                  </ul>
                </section>
              )}
            />
          )}
        </AppShell>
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
          roomChallenge={roomChallenge(screen.moment)}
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

      {screen.name === 'room-duel' && session?.challenges?.[screen.cid] && (
        <RoomDuelScreen
          key={screen.cid}
          ch={session.challenges[screen.cid]}
          me={session.me}
          presence={Object.fromEntries(session.members.map((m) => [m.id, m.online]))}
          api={session.challengeApi}
          model={model}
          onSettled={(ds) => settleRoomDuel(session.challenges[screen.cid], ds)}
          onComplete={(ds) => finishRoomDuel(session.challenges[screen.cid], ds)}
          onBack={toRoom}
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
          pointsNote={`Your points: ${ledger.total}`}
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
        <NextOverCallSheet calls={calls} probs={callProbs} onChoose={chooseCall} onLock={lockCalls} onExpire={expireCall} hidden={deathOpen} />
      )}
      {feed.milestoneData && (
        <MilestoneCallSheet milestones={milestones} onChoose={chooseMilestone} onLock={lockMilestones} onExpire={expireMilestone} />
      )}
      <DeathOverSheet calls={calls} captain={captain} probs={callProbs} onChooseCall={chooseCall} onChooseBowler={chooseCaptain} onLock={lockDeath} onExpire={lockDeath} />
      <CaptainCallSheet captain={deathOpen ? { ...captain, window: null } : captain} onChoose={chooseCaptain} onLock={lockCaptain} onExpire={lockCaptain} />
      <DrsCallSheet drs={drs} data={reviewData} onChoose={reviews.choose} onExpire={reviews.expire} />
      <ThirdUmpire drs={drs} onReveal={reviews.reveal} onFinish={reviews.finish} />
      <CallVerdict verdict={shown === 'verdict' ? verdict : null} onDismiss={dismissVerdict} team={team} />
      {shown === 'banner' && banners.head && <Banner key={banners.head.key} banner={banners.head} onShown={banners.shown} onDone={banners.done} />}
      <LockStamp />
      {shown === 'story' && catchup.prompt && <CatchUpPrompt prompt={catchup.prompt} onStart={catchup.start} onSkip={catchup.skip} />}
      {shown === 'story' && catchup.story && (
        <Suspense fallback={null}><StoryPlayer story={catchup.story} captionOf={catchup.captionOf} onGo={catchup.go} onClose={catchup.close} onJump={() => { catchup.close(); if (demo) feed.play?.(); }} /></Suspense>
      )}

      {shown === 'coach' && (
        <CoachMark
          step={TOUR[tourStep]}
          index={tourStep}
          count={TOUR.length}
          waiting={Boolean(calls.window || milestones.window || captain.window || drs.current)}
          onNext={nextStep}
          onBack={() => goStep(Math.max(0, tourStep - 1))}
          onSkip={() => setTourStep(null)}
        />
      )}

      {session && (
        <ChallengeSheet
          pending={pending}
          hist={feed.overHistogram}
          me={session.me}
          onAct={(id, action) => session.challengeApi.act(id, action)}
          onPlay={(ch) => setScreen({ name: 'room-duel', cid: ch.id })}
          onDismiss={dismissChallenge}
        />
      )}
      {session && <FinalStandings open={finalOpen} info={feed.info} standings={session.standings} me={session.me} onClose={() => setFinalOpen(false)} />}

      <SettingsSheet
        open={settingsOpen}
        model={model}
        onClose={() => setSettingsOpen(false)}
        onResetMemory={() => setModel(clearModel())}
      />
    </div>
    </OverlayContext.Provider>
    </PlayerProvider>
  );
}
