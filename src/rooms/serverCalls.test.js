import { describe, expect, it } from 'vitest';
import match from '../data/ipl-1529276.json';
import currentOdds from '../data/ipl-context-odds.json';
import milestoneData from '../data/ipl-milestones.json';
import { parseCricsheet } from '../match/cricsheet.js';
import { decide } from '../match/milestones.js';
import { answerFor, mergeScores, milestoneCallsAt, milestoneQuestions, nextHostRefs, nextOverQuestions, tallyFromServer } from './serverCalls.js';
import { createRoomSync } from './serverSync.js';

const { info, events: log } = parseCricsheet(match);

/** The log up to and including the 6th legal ball of an over (`over` counts from 0). */
function upTo(innings, over) {
  let legal = 0;
  const i = log.findIndex((e) => e.type === 'ball' && e.legal && e.innings === innings && e.over === over && ++legal === 6);
  return log.slice(0, i + 1);
}

const probs = { runs: { low: 0.25, mid: 0.4, high: 0.35 }, wicket: { yes: 0.3, no: 0.7 }, boundary: { yes: 0.7, no: 0.3 } };
const death = (innings, over, runs, extra = []) => [
  ...Array.from({ length: 6 }, (_, i) => ({ type: 'ball', innings, over, legal: true, runs: { total: i === 0 ? runs : 0, batter: 0 }, wickets: [] })),
  ...extra,
];

describe('questions and answers', () => {
  it('names three next-over questions with the points for every answer', () => {
    const q = nextOverQuestions({ id: '1-2', kind: 'early', probs });
    expect(q.map((x) => x.ref)).toEqual(['next:1-2:runs', 'next:1-2:wicket', 'next:1-2:boundary']);
    expect(q[1]).toMatchObject({ type: 'call_wicket', choice_points: { yes: 33, no: 14 } });
  });

  it('keeps points in the range the server accepts, even for a chance of zero', () => {
    const [runs] = nextOverQuestions({ id: '1-2', kind: 'early', probs: { ...probs, runs: { low: 0, mid: 1, high: 0 } } });
    expect(runs.choice_points).toEqual({ low: 1000, mid: 10, high: 1000 });
  });

  it('answers a next-over question only when the over is finished, with the death bands in death overs', () => {
    expect(answerFor('next:1-1:runs', log.slice(0, 8))).toBeNull();
    expect(answerFor('next:1-15:runs', death(1, 15, 16))).toBe('b15');
    expect(answerFor('next:1-1:wicket', upTo(1, 1))).toMatch(/yes|no/);
  });

  it('rebuilds the milestone calls from the log and decides them', () => {
    const events = upTo(1, 5);
    const calls = milestoneCallsAt(log, 1, 6, milestoneData);
    expect(calls).toEqual(milestoneCallsAt(events, 1, 6, milestoneData));
    const window = { id: 'm-1-6', calls };
    const [first] = milestoneQuestions(window);
    expect(first.ref).toBe(`ms:m-1-6:${calls[0].id}`);
    expect(Object.keys(first.choice_points)).toEqual(['yes', 'no']);
    expect(answerFor(first.ref, events, decide, milestoneData)).toBeNull();
    expect(answerFor(first.ref, log, decide, milestoneData)).toMatch(/yes|no/);
  });

  it("puts the server's points in place of Firebase's for its own features", () => {
    const merged = mergeScores(
      { a: { x: { points: 99, source: 'call' }, y: { points: 20, source: 'toss' } } },
      [
        { player_ref: 'a', by_type: { call_runs: 10, call_wicket: 14, milestone_total: 7 } },
        { player_ref: 'a', by_type: { call_runs: 5 } },
        { player_ref: null, by_type: { call_runs: 50 } },
      ],
    );
    expect(Object.fromEntries(Object.values(merged.a).map((e) => [e.source, e.points]))).toEqual({ toss: 20, call: 29, milestone: 7 });
    expect(Object.keys(merged)).toEqual(['a']);
  });

  it('counts how many in the room were right', () => {
    const windows = [{ ref: 'next:1-15:runs', choice_counts: { b15: 2, u10: 1 } }];
    expect(tallyFromServer(windows, { id: '1-15', kind: 'death' }, death(1, 15, 16))).toEqual({ runs: { right: 2, total: 3 } });
  });
});

describe('who takes over as host', () => {
  it('is whoever is online, earliest first, never me', () => {
    const members = [{ id: 'me', online: true }, { id: 'gone', online: false }, { id: 'ann', online: true }, { id: 'bob', online: true }];
    expect(nextHostRefs(members, 'me')).toEqual(['ann', 'bob']);
  });
});

/** A pretend server with one room. */
function fakeServer() {
  const windows = [];
  const sent = [];
  const api = {
    request: async (method, path, { body, key } = {}) => {
      sent.push({ route: `${method} ${path}`, body, key });
      if (path === '/rooms') return { id: 'r1', role: 'host' };
      if (path === '/rooms/r1/join') return { id: 'r1', role: 'fan' };
      if (path === '/rooms/r1/windows' && method === 'POST') {
        windows.push({ id: `w${windows.length + 1}`, ref: body.ref, status: 'open', locked: false });
        return windows.at(-1);
      }
      if (path === '/rooms/r1/windows') return windows.map((w) => ({ ...w }));
      if (path.endsWith('/settle')) windows.find((w) => path.includes(`/${w.id}/`)).status = 'settled';
      return path.endsWith('/leaderboard') ? [] : {};
    },
  };
  return { api, windows, sent, routes: () => sent.map((s) => s.route) };
}

function setup({ isHost = true, server = fakeServer() } = {}) {
  const published = [];
  const notices = [];
  const clock = { now: 1_000_000 };
  const feed = { info, overOutcomes: currentOdds, milestoneData, emittedAt: () => clock.now, serverNow: () => clock.now };
  const sync = createRoomSync({ api: server.api, code: 'ABC123', me: 'p1', matchId: 'm', feed, publishRoom: async (id) => published.push(id), onNotice: (n) => notices.push(n), now: () => clock.now, wait: async () => { clock.now += 20000; } });
  const tick = (events, serverRoom = null) => sync.tick({ events, serverRoom, isHost });
  return { ...server, sync, tick, published, notices, clock };
}

describe('room sync', () => {
  it('the host makes the server room and tells the others where it is', async () => {
    const t = setup();
    await t.tick([]);
    expect(t.published).toEqual(['r1']);
    expect(t.sent[0].body).toEqual({ name: 'ABC123', match_id: 'm', player_ref: 'p1' });
  });

  it('a fan joins the room the host named, and waits when there is none', async () => {
    const t = setup({ isHost: false });
    await t.tick([]);
    expect(t.sent).toHaveLength(0);
    await t.tick([], 'r1');
    expect(t.routes()[0]).toBe('POST /rooms/r1/join');
  });

  it('the host opens the questions when an over ends, then settles them when the next one is over', async () => {
    const t = setup();
    await t.tick(upTo(1, 0).slice(0, -1));
    await t.tick(upTo(1, 0));
    expect(t.windows.map((w) => w.ref)).toEqual(['next:1-1:runs', 'next:1-1:wicket', 'next:1-1:boundary']);
    expect(t.sent.find((s) => s.route === 'POST /rooms/r1/windows').body.lock_seconds).toBe(35);
    expect(t.routes().filter((r) => r.endsWith('/settle'))).toEqual([]);
    await t.tick(upTo(1, 1));
    expect(t.routes().filter((r) => r.endsWith('/settle'))).toHaveLength(3);
    const answers = t.sent.filter((s) => s.route.endsWith('/settle')).map((s) => s.body.correct_choice);
    expect(answers).toEqual(['runs', 'wicket', 'boundary'].map((c) => answerFor(`next:1-1:${c}`, upTo(1, 1))));
  });

  it('a fan never opens or settles', async () => {
    const t = setup({ isHost: false });
    await t.tick(upTo(1, 0).slice(0, -1), 'r1');
    await t.tick(upTo(1, 0), 'r1');
    await t.tick(upTo(1, 1), 'r1');
    expect(t.windows).toHaveLength(0);
  });

  it('sends each locked call to its question, with a key that makes a retry safe', async () => {
    const t = setup({ isHost: false });
    await t.tick([], 'r1');
    t.windows.push({ id: 'w9', ref: 'next:1-1:wicket', status: 'open', locked: false });
    await t.sync.sendNextOver('1-1', { wicket: 'no' }, t.clock.now + 30000);
    expect(t.sent.at(-1)).toMatchObject({ route: 'POST /windows/w9/calls', body: { choice: 'no' }, key: 'next:1-1:wicket' });
  });

  it('says so when a call could not be sent in time', async () => {
    const t = setup({ isHost: false });
    await t.tick([], 'r1');
    await t.sync.sendNextOver('1-1', { wicket: 'no' }, t.clock.now + 10000);
    expect(t.notices).toEqual(['A call was too late and was not counted.']);
  });

  it('is quiet about a server that is down until it comes back', async () => {
    const server = fakeServer();
    const real = server.api.request;
    server.api.request = async () => { throw Object.assign(new Error('down'), { status: 0 }); };
    const t = setup({ server });
    await t.tick([]);
    expect(t.notices).toHaveLength(1);
    server.api.request = real;
    await t.tick([]);
    expect(t.published).toEqual(['r1']);
  });

  /** The same server, with a leaderboard that knows who is host. */
  function roomWithRoles(hostRef) {
    const server = fakeServer();
    const real = server.api.request;
    const roles = { host: hostRef };
    server.api.session = async () => ({ userId: 'user-p1' });
    server.api.request = async (method, path, options) => {
      const reply = await real(method, path, options);
      if (path.endsWith('/host')) roles.host = options.body.player_ref;
      if (!path.endsWith('/leaderboard')) return reply;
      return ['p1', 'p2'].map((ref) => ({ user_id: `user-${ref}`, player_ref: ref, role: roles.host === ref ? 'host' : 'fan', by_type: {} }));
    };
    return { server, roles };
  }

  it('the host hands over to the next member on the server before leaving', async () => {
    const { server } = roomWithRoles('p1');
    const t = setup({ server });
    await t.tick([]);
    expect(await t.sync.handOver(['not-on-server', 'p2'])).toBe(true);
    expect(t.sent.at(-1)).toMatchObject({ route: 'POST /rooms/r1/host', body: { player_ref: 'p2' } });
    expect(t.sync.getState().host).toBe(false);
    expect(await t.sync.handOver(['p2'])).toBe(false); // only a host can hand over
  });

  it('a fan has nothing to hand over', async () => {
    const t = setup({ isHost: false });
    await t.tick([], 'r1');
    expect(await t.sync.handOver(['p2'])).toBe(false);
    expect(t.routes().some((r) => r.endsWith('/host'))).toBe(false);
  });

  it('a member who is handed the role starts opening questions, without the backlog', async () => {
    const { server, roles } = roomWithRoles('p2');
    const t = setup({ isHost: false, server });
    await t.tick(upTo(1, 0).slice(0, -1), 'r1');
    expect(t.sync.getState().host).toBe(false);
    roles.host = 'p1';
    await t.tick(upTo(1, 0).slice(0, -1), 'r1');
    expect(t.sync.getState().host).toBe(true);
    await t.tick(upTo(1, 0).slice(0, -1), 'r1'); // notes where the match is now
    await t.tick(upTo(1, 0), 'r1');
    expect(t.windows.map((w) => w.ref)).toEqual(['next:1-1:runs', 'next:1-1:wicket', 'next:1-1:boundary']);
  });
});
