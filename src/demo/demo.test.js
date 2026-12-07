import { describe, expect, it } from 'vitest';
import matchJson from '../data/ipl-1529276.json';
import history from '../data/ipl-1529276-head-to-head.json';
import milestoneData from '../data/ipl-milestones.json';
import overData from '../data/ipl-next-over.json';
import { parseCricsheet } from '../match/cricsheet.js';
import { createReplayFeed } from '../match/feed.js';
import { createMilestoneState, milestoneReducer } from '../match/milestones.js';
import { callReducer, createCallState, probabilities } from '../match/overCall.js';
import { windowKind } from '../match/phases.js';
import { basePoints, starSummary } from '../match/starPicks.js';
import { createTriggerState, stepTriggers } from '../match/triggers.js';
import overlay from '../data/simulated-reviews.json';
import captainModel from '../data/captain-model.json';
import { allReviews } from '../match/drs.js';
import { captainReducer, createCaptainState, opensCaptain } from '../match/captain.js';
import { STAGES, lastBallIndex, markers, overEnd, reviewAnchor, snap, stageAt, stagePositions, tourMatchup } from './stages.js';
import { TOUR } from './tour.js';

const parsed = parseCricsheet(matchJson);
const source = parsed.events;
const ms = markers(source, history);
const simReviews = allReviews(source, { overlay, simulated: true });
const msSim = markers(source, history, simReviews);
const stagesSim = stagePositions(source, msSim);
const stages = stagePositions(source, ms);
const at = (id) => stages.find((s) => s.id === id).position;
const probs = probabilities(overData);

/** Jump to `position` the way the Demo Tour does: rebuild the engines from the log up to there. */
function jump(position) {
  const events = source.slice(0, snap(source, position));
  const q = lastBallIndex(events);
  const input = { events, now: 1, maxOvers: 20, blocked: false };
  const calls = callReducer(callReducer(createCallState(), { type: 'reset', processed: q }), { type: 'events', ...input, probs, opensBefore: (n) => windowKind(n) === 'over' });
  const mile = milestoneReducer(milestoneReducer(createMilestoneState(), { type: 'reset', processed: q }), { type: 'events', ...input, data: milestoneData, opensBefore: (n) => windowKind(n) === 'milestone' });
  const trig = stepTriggers(stepTriggers(createTriggerState(), events.slice(0, q), history).state, events, history);
  return { events, calls, mile, trig };
}

describe('stages', () => {
  it('lists the stages in order, ready for DRS Call and Captain\'s Call to slot in', () => {
    expect(STAGES.map((s) => s.label)).toEqual(['Pre-match', 'Powerplay', 'Middle overs', 'Death overs', 'Review moment', 'Innings break', 'Result']);
    expect(Array.isArray(STAGES[4].features)).toBe(true);
    expect(TOUR.map((t) => t.id)).toEqual(['toss', 'star', 'nextover', 'milestone', 'playover', 'room', 'catchup', 'drs', 'captain', 'breakdown']);
    for (const t of TOUR) if (t.stage && t.stage !== 'matchup') expect(STAGES.some((s) => s.id === t.stage)).toBe(true);
  });
  it('anchors every stage at a real, ball-aligned position', () => {
    for (const s of stages) {
      expect(s.position).toBeGreaterThanOrEqual(0);
      expect(s.position).toBeLessThanOrEqual(source.length);
      expect(snap(source, s.position)).toBe(s.position);
    }
    expect(at('prematch')).toBe(0);
    expect(at('result')).toBe(source.length);
    expect(at('powerplay')).toBeLessThan(at('middle'));
    expect(at('middle')).toBeLessThan(at('death'));
    expect(at('death')).toBeLessThan(at('break'));
  });
  it('finds wickets and matchup moments for the timeline, and falls back to a wicket for the review', () => {
    expect(ms.filter((m) => m.type === 'wicket').length).toBe(16);
    expect(ms.some((m) => m.type === 'matchup')).toBe(true);
    expect(ms.some((m) => m.type === 'review')).toBe(false); // the bundled match has no DRS reviews
    expect(reviewAnchor(ms)).toBe(ms.find((m) => m.type === 'wicket').position);
    expect(reviewAnchor([{ type: 'review', position: 9 }, { type: 'wicket', position: 3 }])).toBe(9);
    expect(ms.every((m, i) => i === 0 || ms[i - 1].position <= m.position)).toBe(true);
  });
  it('anchors the review stage at the first simulated review while the overlay is on', () => {
    expect(msSim.filter((m) => m.type === 'review')).toHaveLength(4);
    expect(msSim.find((m) => m.type === 'review').text).toContain('Simulated review');
    const first = stagesSim.find((s) => s.id === 'review').position;
    expect(first).toBe(snap(source, overlay.reviews[0].seq + 1));
    expect(source[first - 1].label).toBe(overlay.reviews[0].label);
    expect(stageAt(source.slice(0, first), first, stagesSim, parsed.info)).toBe('review');
  });
  it('the overlay switched off leaves only what the real feed reports', () => {
    expect(allReviews(source, { overlay, simulated: false })).toHaveLength(0);
    expect(stages.find((s) => s.id === 'review').position).toBe(reviewAnchor(ms)); // the first wicket
  });
  it('names the stage at a position', () => {
    const at2 = (p) => stageAt(source.slice(0, p), p, stages, parsed.info);
    expect(at2(0)).toBe('prematch');
    expect(at2(at('powerplay'))).toBe('powerplay');
    expect(at2(at('middle'))).toBe('middle');
    expect(at2(at('death'))).toBe('death');
    expect(at2(at('break'))).toBe('break');
    expect(at2(source.length)).toBe('result');
    expect(at2(at('powerplay') + 3)).toBe('powerplay');
    expect(at2(at('middle') + 12)).toBe('middle');
  });
});

describe('jumping rebuilds state from the event log', () => {
  it('opens Next Over Call at the powerplay anchor, and only for the over about to start', () => {
    const j = jump(at('powerplay'));
    expect(j.calls.window).not.toBeNull();
    expect(j.calls.window.over).toBe(1); // over 2 is next
    expect(j.mile.window).toBeNull();
  });
  it('opens Milestone Call at the middle-overs anchor with 2 or 3 calls', () => {
    const j = jump(at('middle'));
    expect(j.mile.window).not.toBeNull();
    expect(j.mile.window.calls.length).toBeGreaterThanOrEqual(2);
    expect(j.calls.window).toBeNull(); // no Next Over Call in the middle overs
  });
  it('opens Next Over Call again in the death overs', () => {
    const j = jump(at('death'));
    expect(j.calls.window.over).toBe(15); // over 16
  });
  it('offers no calls for the overs that were skipped', () => {
    const j = jump(at('death'));
    expect(j.calls.history).toEqual([]);
    expect(j.calls.pending).toEqual([]);
    expect(j.mile.live).toEqual([]);
    expect(j.mile.history).toEqual([]);
  });
  it('a jump to a quiet position opens nothing', () => {
    const j = jump(at('powerplay') + 4);
    expect(j.calls.window).toBeNull();
    expect(j.mile.window).toBeNull();
  });
  it('settles calls locked before a jump when the log already decides them', () => {
    let calls = callReducer(createCallState(), { type: 'events', events: source.slice(0, at('powerplay')), probs, now: 1, maxOvers: 20, blocked: false, opensBefore: (n) => windowKind(n) === 'over' });
    calls = callReducer(callReducer(calls, { type: 'choose', category: 'wicket', choice: 'no' }), { type: 'lock' });
    expect(calls.pending).toHaveLength(1);
    const events = source.slice(0, at('death'));
    const after = callReducer(calls, { type: 'reset', processed: lastBallIndex(events), events, probs });
    expect(after.pending).toEqual([]);
    expect(after.history).toHaveLength(1); // over 2 is long over: it settled instead of vanishing
    expect(after.history[0].verdicts[0].category).toBe('wicket');
    const early = callReducer(calls, { type: 'reset', processed: 3, events: source.slice(0, 3), probs });
    expect(early.history).toHaveLength(0); // jumping back before that over drops it
  });
  it('keeps what was already earned when it jumps', () => {
    const earned = { ...createCallState(), total: 40, history: [{ id: 'x' }] };
    const r = callReducer(earned, { type: 'reset', processed: 5 });
    expect(r.total).toBe(40);
    expect(r.history).toHaveLength(1);
    expect(r.window).toBeNull();
    expect(r.processed).toBe(5);
  });
  it('fires the innings break moment at its anchor and a matchup moment at its marker', () => {
    expect(jump(at('break')).trig.fired.map((m) => m.type)).toContain('innings-break');
    const m = tourMatchup(ms);
    expect(m).not.toBeNull();
    expect(jump(m.position).trig.fired.map((f) => f.type)).toContain('matchup');
  });
  it('recalculates Star Picks for the skipped balls from the log', () => {
    const picks = { captain: 'SV Samson', vice: 'Q de Kock' };
    const early = starSummary(picks, source.slice(0, at('powerplay')));
    const late = starSummary(picks, source.slice(0, at('death')));
    const full = starSummary(picks, source);
    expect(late.total).toBeGreaterThanOrEqual(early.total);
    expect(full.total).toBeGreaterThan(0);
    // jumping straight to the end gives exactly what playing through would
    const base = basePoints(source);
    expect(full.captain.points).toBe((base.get('SV Samson') ?? 0) * 2);
    expect(starSummary(picks, source.slice(0, 0)).total).toBe(0);
  });
  it('overEnd finds the 6th legal ball of an over, wides included', () => {
    const p = overEnd(source, 1, 0);
    const legal = source.slice(0, p).filter((e) => e.type === 'ball' && e.over === 0 && e.legal).length;
    expect(legal).toBe(6);
  });
});

describe('the demo feed', () => {
  it('seeks to a ball-aligned position, paused, and can go back and forward', () => {
    const feed = createReplayFeed(parsed, { seekable: true, speeds: [1, 10, 30, 60] });
    expect(feed.speeds).toContain(60);
    const p = feed.seek(at('death'));
    expect(p).toBe(at('death'));
    expect(feed.getSnapshot().events).toHaveLength(p);
    expect(feed.getSnapshot().status.playing).toBe(false);
    feed.seek(3);
    expect(feed.getSnapshot().events.length).toBeLessThan(p);
    feed.seek(source.length);
    expect(feed.getSnapshot().status.finished).toBe(true);
    feed.setSpeed(60);
    expect(feed.getSnapshot().status.speed).toBe(60);
  });
  it('a live match feed has no seek', () => {
    expect(createReplayFeed(parsed).seek).toBeUndefined();
  });
});

describe("the Death overs stage opens Captain's Call first", () => {
  const team = parsed.info.teams[1]; // the demo backs Mumbai Indians, who bowl the first innings
  const deathAt = at('death');
  const events = source.slice(0, deathAt);
  const q = lastBallIndex(events);
  const input = { events, now: 1, maxOvers: 20, blocked: false };
  const squadOf = (t) => parsed.info.players[t] ?? [];

  it('the bowling side gets Captain\'s Call and no Next Over Call at that moment', () => {
    const cap = captainReducer(captainReducer(createCaptainState(), { type: 'reset', processed: q }), { type: 'events', ...input, info: parsed.info, model: captainModel, squadOf, opensBefore: (n, innings) => opensCaptain(n, innings, team, events) });
    expect(cap.window).toMatchObject({ id: 'c-1-15', completed: 15 });
    const calls = callReducer(callReducer(createCallState(), { type: 'reset', processed: q }), { type: 'events', ...input, probs, opensBefore: (n, innings) => windowKind(n) === 'over' && !opensCaptain(n, innings, team, events) });
    expect(calls.window).toBeNull();
  });

  it('the batting side still gets Next Over Call', () => {
    const batting = parsed.info.teams[0];
    const cap = captainReducer(captainReducer(createCaptainState(), { type: 'reset', processed: q }), { type: 'events', ...input, info: parsed.info, model: captainModel, squadOf, opensBefore: (n, innings) => opensCaptain(n, innings, batting, events) });
    expect(cap.window).toBeNull();
    const calls = callReducer(callReducer(createCallState(), { type: 'reset', processed: q }), { type: 'events', ...input, probs, opensBefore: (n, innings) => windowKind(n) === 'over' && !opensCaptain(n, innings, batting, events) });
    expect(calls.window?.id).toBe('1-15');
  });
});
