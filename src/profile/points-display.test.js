// The two kinds of points are labelled apart, and the rank still uses server points only.
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PointsSummary } from '../components/PointsSummary.jsx';
import { ChipText, PointsNote } from '../components/profile/ProfileChip.jsx';
import { MATCH_POINTS_LABEL, RANK_POINTS_LABEL, RANK_RULE } from './labels.js';
import { createProfileStore } from './profile.js';
import { RANKS, rankFor } from './rank.js';

const draw = (Component, props) => renderToStaticMarkup(h(Component, props));
const BREAKDOWN = [{ feature: 'star', label: 'Star Picks', points: 40 }, { feature: 'captain', label: "Captain's Call", points: 12 }];

function memoryStorage() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
}

describe('labels', () => {
  it('names server rank points and this match\'s points differently, and says what the rank counts', () => {
    expect(RANK_POINTS_LABEL).toBe('Rank points (from room calls)');
    expect(MATCH_POINTS_LABEL).toBe('This match, this device');
    expect(RANK_RULE).toMatch(/only counts Next Over Call and Milestone Call that the server scores in rooms/);
  });
});

describe('profile chip and sheet', () => {
  it('the chip shows rank points and this match\'s points as two labelled numbers', () => {
    const html = draw(ChipText, { name: 'Sagar', rank: rankFor(20), rankPoints: 20, matchPoints: 352 });
    expect(html).toContain('Net Bowler · 20 rank pts');
    expect(html).toContain('This match: 352');
  });

  it('the sheet labels both numbers and explains the rank rule', () => {
    const html = draw(PointsNote, { rankPoints: 20, matchPoints: 352 });
    expect(html).toContain('Rank points (from room calls): <strong>20</strong>');
    expect(html).toContain('This match, this device: <strong>352</strong>');
    expect(html).toContain(RANK_RULE);
  });
});

describe('Your points on the Calls page', () => {
  it('in the live app with a server, says these are this match\'s points and what the rank counts', () => {
    const html = draw(PointsSummary, { total: 52, breakdown: BREAKDOWN, open: true, rankNote: true });
    expect(html).toContain('Your points: this match, this device');
    expect(html).toContain(RANK_RULE);
    expect(html).toContain('Star Picks');
  });

  it('in the Demo Tour and without a server, reads exactly as before', () => {
    const html = draw(PointsSummary, { total: 52, breakdown: BREAKDOWN, open: true });
    expect(html).toContain('<span>Your points</span>');
    expect(html).not.toContain(RANK_RULE);
    expect(html).not.toContain('this device');
  });
});

describe('the rank still uses server points only', () => {
  it('keeps the ladder exactly as it was', () => {
    expect(RANKS.map((r) => [r.name, r.min])).toEqual([
      ['Net Bowler', 0], ['Opener', 50], ['Middle Order', 150], ['Finisher', 300], ['Captain', 600], ['Legend', 1000],
    ]);
  });

  it('comes from the server\'s /me points, whatever this match is worth on the device', async () => {
    const api = { setName: () => {}, request: async () => ({ user_id: 'u1', name: 'Sagar', points: 20, tickets: 0, username: null }) };
    const store = createProfileStore({ api, storage: memoryStorage() });
    await store.load();
    expect(store.getState()).toMatchObject({ points: 20, rank: { name: 'Net Bowler', points: 20 } });
    // a big match on the device changes nothing: the store is never given device points
    const chip = draw(ChipText, { name: 'Sagar', rank: store.getState().rank, rankPoints: store.getState().points, matchPoints: 5000 });
    expect(chip).toContain('Net Bowler · 20 rank pts');
    expect(chip).not.toContain('Legend');
  });
});
