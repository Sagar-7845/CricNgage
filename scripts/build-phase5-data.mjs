// Offline: derive the Phase 5a pricing data from the Cricsheet IPL archive.
//   node scripts/build-phase5-data.mjs <folder with the archive's .json files>
// Writes src/data/ipl-toss.json and src/data/ipl-milestones.json. The archive itself is never committed.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) throw new Error('Usage: node scripts/build-phase5-data.mjs <archive folder>');

const isWicket = (k) => k !== 'retired hurt' && k !== 'retired not out';
const pair = () => [0, 0]; // [reached, total]
const batter50 = Array.from({ length: 50 }, pair); // by the batter's exact score, 0..49
const partnership50 = Array.from({ length: 50 }, pair); // by the partnership's exact runs, 0..49
const SPAN_STARTS = [6, 9, 12]; // overs completed when a 3-over milestone window opens
const wicketBucket = (w) => (w <= 1 ? 0 : w <= 3 ? 1 : 2);
const span = Object.fromEntries(SPAN_STARTS.map((k) => [k, [[], [], []]]));
// Phase 5c: the same three tables split by innings (index 0 = first, 1 = second), for context-aware odds.
const batter50By = [0, 1].map(() => Array.from({ length: 50 }, pair));
const partnership50By = [0, 1].map(() => Array.from({ length: 50 }, pair));
const spanBy = [0, 1].map(() => Object.fromEntries(SPAN_STARTS.map((k) => [k, [[], [], []]])));
let inningsCount = 0;
const toss = { matches: 0, bat: 0, field: 0 };
let matches = 0;

for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
  const m = JSON.parse(readFileSync(join(dir, f), 'utf8'));
  matches += 1;
  const d = m.info?.toss?.decision;
  if (d === 'bat' || d === 'field') {
    toss.matches += 1;
    toss[d] += 1;
  }
  inningsCount = 0;
  for (const inn of m.innings) {
    if (inn.super_over) continue;
    const ii = Math.min(inningsCount, 1);
    inningsCount += 1;
    const bat = new Map(); // batter -> { runs, seen:Set of scores hit, resolved }
    const seenBat = new Map(); // batter -> Set of scores passed through exactly
    let teamRuns = 0;
    let wickets = 0;
    let sincePartnership = 0;
    const seenP = new Set();
    const pairsP = [];
    const batSeen = [];
    const overRuns = []; // per over index: runs
    const wktsAtOverStart = [];
    for (const over of inn.overs) {
      wktsAtOverStart[over.over] = wickets;
      let r = 0;
      for (const del of over.deliveries) {
        r += del.runs.total;
        teamRuns += del.runs.total;
        sincePartnership += del.runs.total;
        const b = del.batter;
        const s = (bat.get(b) ?? 0) + del.runs.batter;
        bat.set(b, s);
        if (s >= 25 && s <= 49) {
          const key = `${b}:${s}`;
          if (!seenBat.has(key)) { seenBat.set(key, 1); batSeen.push({ b, s }); }
        }
        if (sincePartnership <= 49) {
          const key = `${wickets}:${sincePartnership}`;
          if (!seenP.has(key)) { seenP.add(key); pairsP.push({ w: wickets, p: sincePartnership }); }
        }
        for (const w of del.wickets ?? []) {
          if (isWicket(w.kind)) {
            wickets += 1;
            sincePartnership = 0;
          }
        }
      }
      overRuns[over.over] = r;
    }
    // Resolve batter samples: reached 50 at the end of the innings?
    const finalScore = bat;
    for (const x of batSeen) {
      batter50[x.s][1] += 1;
      batter50By[ii][x.s][1] += 1;
      if ((finalScore.get(x.b) ?? 0) >= 50) { batter50[x.s][0] += 1; batter50By[ii][x.s][0] += 1; }
    }
    // Partnership samples: did that partnership (same wicket count) get to 50?
    // Re-walk to find the best partnership reached in each wicket-count segment.
    const best = new Map();
    {
      let w2 = 0;
      let run = 0;
      for (const over of inn.overs) {
        for (const del of over.deliveries) {
          run += del.runs.total;
          best.set(w2, Math.max(best.get(w2) ?? 0, run));
          for (const w of del.wickets ?? []) {
            if (isWicket(w.kind)) { w2 += 1; run = 0; }
          }
        }
      }
    }
    for (const x of pairsP) {
      partnership50[x.p][1] += 1;
      partnership50By[ii][x.p][1] += 1;
      if ((best.get(x.w) ?? 0) >= 50) { partnership50[x.p][0] += 1; partnership50By[ii][x.p][0] += 1; }
    }
    // Runs added in the next three overs, by wickets down at the window.
    let cumulative = 0;
    const startRuns = [];
    for (let o = 0; o < 20; o++) { startRuns[o] = cumulative; cumulative += overRuns[o] ?? 0; }
    for (const k of SPAN_STARTS) {
      if (overRuns[k] === undefined) continue; // the innings did not reach that over
      const added = (overRuns[k] ?? 0) + (overRuns[k + 1] ?? 0) + (overRuns[k + 2] ?? 0);
      const h = span[k][wicketBucket(wktsAtOverStart[k])];
      h[added] = (h[added] ?? 0) + 1;
      const hb = spanBy[ii][k][wicketBucket(wktsAtOverStart[k])];
      hb[added] = (hb[added] ?? 0) + 1;
    }
  }
}

const fill = (h) => Array.from({ length: Math.max(0, ...Object.keys(h).map(Number)) + 1 }, (_, i) => h[i] ?? 0);
const outSpan = Object.fromEntries(SPAN_STARTS.map((k) => [k, span[k].map(fill)]));
const outSpanBy = spanBy.map((s) => Object.fromEntries(SPAN_STARTS.map((k) => [k, s[k].map(fill)])));
writeFileSync('src/data/ipl-toss.json', JSON.stringify(toss) + '\n');
writeFileSync('src/data/ipl-milestones.json', JSON.stringify({ matches, batter50, partnership50, span: outSpan, batter50By, partnership50By, spanBy: outSpanBy }) + '\n');
console.log({ matches, toss, b50_30: batter50[30], p50_20: partnership50[20], spans: SPAN_STARTS.map((k) => outSpan[k].map((h) => h.reduce((a, c) => a + c, 0))) });
