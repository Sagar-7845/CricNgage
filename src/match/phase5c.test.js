import { describe, expect, it } from 'vitest';
import matchJson from '../data/ipl-1529276.json';
import contextOdds from '../data/ipl-context-odds.json';
import milestoneData from '../data/ipl-milestones.json';
import tossData from '../data/ipl-toss.json';
import captainModel from '../data/captain-model.json';
import reviewData from '../data/ipl-reviews.json';
import overlay from '../data/simulated-reviews.json';
import { parseCricsheet } from './cricsheet.js';
import { RUN_BANDS, bandKind, contextKey, probabilities } from './overCall.js';
import { totalChance } from './milestones.js';
import { BOT_DEFS, botReport, makeBots } from '../demo/bots.js';
import { aggregate } from '../rooms/scores.js';
import { TOUR } from '../demo/tour.js';
import { STAGES } from '../demo/stages.js';

const parsed = parseCricsheet(matchJson);
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);

describe('context-aware odds', () => {
  it('death-over and powerplay odds differ', () => {
    const pp = probabilities(contextOdds, { over: 2, wickets: 0, innings: 1 });
    const death = probabilities(contextOdds, { over: 17, wickets: 0, innings: 1 });
    expect(death.boundary.yes).not.toBeCloseTo(pp.boundary.yes, 2);
    expect(death.wicket.yes).not.toBeCloseTo(pp.wicket.yes, 2);
  });

  it('each set of run bands sums to 100%', () => {
    for (const over of [0, 3, 8, 14, 15, 17, 19]) {
      for (const wickets of [0, 4, 7]) {
        for (const innings of [1, 2]) {
          const p = probabilities(contextOdds, { over, wickets, innings });
          expect(sum(p.runs)).toBeCloseTo(1, 6);
          expect(Object.keys(p.runs)).toEqual(RUN_BANDS[bandKind(over)].map((b) => b.id));
        }
      }
    }
  });

  it('uses four death bands and three early bands', () => {
    expect(RUN_BANDS.early).toHaveLength(3);
    expect(RUN_BANDS.death).toHaveLength(4);
    expect(bandKind(14)).toBe('early');
    expect(bandKind(15)).toBe('death');
  });

  it('every bucket has at least 200 overs, or records the wider bucket it fell back to', () => {
    for (const [key, b] of Object.entries(contextOdds.buckets)) {
      expect(b.overs, key).toBeGreaterThanOrEqual(200);
    }
    expect(contextKey({ over: 17, wickets: 7, innings: 2 })).toMatch(/^\d-\d-1$/);
  });

  it('milestone chances still work for either innings', () => {
    for (const innings of [1, 2]) {
      const p = totalChance(milestoneData, 6, 1, 20, innings);
      expect(p).toBeGreaterThan(0);
      expect(p).toBeLessThan(1);
    }
  });
});

describe('Demo room bots', () => {
  const bots = makeBots(parsed.info.teams);
  const ctx = { info: parsed.info, bots, tossData, milestoneData, overOutcomes: contextOdds, captainModel, reviewData, overlay, simulated: true };
  const report = botReport(parsed.events, ctx);

  it('has four labelled bots, two per team', () => {
    expect(bots).toHaveLength(4);
    for (const t of parsed.info.teams) expect(bots.filter((b) => b.team === t)).toHaveLength(2);
    for (const b of bots) expect(b.nickname).toMatch(/\(bot, [A-Z]+\)$/);
    expect(BOT_DEFS).toHaveLength(4);
  });

  it('puts every bot action through the ledger: entries, room scores and the leaderboard agree', () => {
    expect(report.entries.length).toBeGreaterThan(0);
    const ids = report.entries.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of report.entries) expect(e.id).toBe(`${e.feature}-${e.id.slice(e.feature.length + 1, -e.playerId.length - 1)}-${e.playerId}`);
    const members = bots.map((b) => ({ id: b.id, nickname: b.nickname, team: b.team }));
    const standings = aggregate(report.scores, members, parsed.info.teams);
    for (const b of bots) {
      const own = report.entries.filter((e) => e.playerId === b.id).reduce((s, e) => s + e.points, 0);
      expect(standings.ranking.find((p) => p.id === b.id).total).toBe(own);
    }
    const teamSum = standings.teams.reduce((s, t) => s + t.total, 0);
    expect(teamSum).toBe(standings.ranking.reduce((s, p) => s + p.total, 0));
  });

  it('records Next Over Call and Captain\'s Call as separate ledger features', () => {
    const features = new Set(report.entries.map((e) => e.feature));
    expect(features.has('call')).toBe(true);
    expect(features.has('captain')).toBe(true);
  });

  it('records the death-over Captain and Next Over parts as separate entries', () => {
    const capt = report.entries.filter((e) => e.feature === 'captain');
    const calls = report.entries.filter((e) => e.feature === 'call');
    const overs = new Set(capt.map((e) => e.id.split('-').slice(1, -1).join('-')));
    expect(capt.every((e) => !calls.some((c) => c.id === e.id))).toBe(true);
    expect(overs.size).toBeGreaterThan(0);
  });

  it('is deterministic', () => {
    expect(botReport(parsed.events, ctx).entries).toEqual(report.entries);
  });
});

describe('tour', () => {
  it('has a room step that opens the chat tab', () => {
    const room = TOUR.find((t) => t.id === 'room');
    expect(room.tab).toBe('room');
    expect(STAGES.some((s) => s.id === 'review')).toBe(true);
    expect(STAGES.some((s) => s.id === 'death')).toBe(true);
  });
});
