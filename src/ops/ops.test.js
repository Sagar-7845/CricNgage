// The "Under the hood" page: its requests, and what it draws.
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/client.js';
import { Architecture, Checks, Counters, KeyForm, Lab } from '../components/hood/views.jsx';
import { clampAttempts, createOps, hoodRoute, opsProblem } from './ops.js';

const draw = (Component, props = {}) => renderToStaticMarkup(h(Component, props));
const noop = () => {};

describe('Under the hood', () => {
  it('has its own hidden address', () => {
    expect(hoodRoute('#/hood')).toBe(true);
    expect(['', '#/match', '#/hoodie'].some(hoodRoute)).toBe(false);
  });

  it('sends the typed key in a header, and keeps attempts within bounds', async () => {
    const sent = [];
    const ops = createOps({ open: async (...a) => sent.push(a) }, 'typed-key');
    await ops.counters();
    await ops.checks();
    await ops.lab(9999);
    expect(sent.map((s) => `${s[0]} ${s[1]}`)).toEqual(['GET /ops/counters', 'GET /ops/checks', 'POST /ops/lab']);
    expect(sent.every((s) => s[2].headers['X-Ops-Key'] === 'typed-key')).toBe(true);
    expect(sent[2][2].body).toEqual({ attempts: 500 });
    expect([clampAttempts(''), clampAttempts(0.2), clampAttempts('20')]).toEqual([200, 1, 20]);
  });

  it('explains each way it can fail', () => {
    expect(opsProblem(new ApiError(403, 'Wrong key'))).toBe('Wrong key.');
    expect(opsProblem(new ApiError(404, 'x'))).toContain('switched off');
    expect(opsProblem(new ApiError(0, 'x'))).toContain('waking up');
  });

  it('asks for the key in a password box that the browser should not fill', () => {
    const html = draw(KeyForm, { onOpen: noop, busy: false });
    expect(html).toContain('type="password"');
    expect(html).toContain('autoComplete="off"');
  });

  it('shows the lab result and says it ran inside the server', () => {
    const result = { attempts: 200, capacity: 50, winners: 50, conflicts: 150, errors: 0, places_left: 0, milliseconds: 3448, at_once: 5 };
    const html = draw(Lab, { result, busy: false, onRun: noop });
    for (const text of ['runs inside the server', '150', '3448 ms', 'At most 5']) expect(html).toContain(text);
    expect(html).not.toContain('failed with an error');
  });

  it('shows counters, and green or red checks with a word as well as a colour', () => {
    const counted = draw(Counters, { counters: { repeats_answered: 7, conflicts: 2, late_calls: 1, expired_holds: 0 } });
    expect(counted).toContain('Late calls refused');
    expect(counted).toContain('Conflicts refused (real requests)');
    expect(counted).toContain('Lab runs are not counted');
    const checks = {
      tiers: [{ event: 'A vs B', tier: 'Club', capacity: 10, available: 5, held: 3, sold: 2, ok: true }],
      rooms: { checked: 1, broken: 1, rooms: [{ room: 'X1', leaderboard_total: 0, ledger_total: 10, ok: false }] },
    };
    const html = draw(Checks, { checks });
    for (const text of ['10 = 5 + 3 + 2', 'hood__check--ok', 'hood__check--bad', 'Mismatch', '1 mismatched']) expect(html).toContain(text);
  });

  it('explains the architecture without needing a key', () => {
    expect(draw(Architecture)).toContain('Why each protection exists');
  });
});
