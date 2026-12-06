// Offline: context-aware Next Over Call odds from the Cricsheet IPL archive.
//   node scripts/build-context-odds.mjs <folder with the archive's .json files>
// Writes src/data/ipl-context-odds.json. The archive itself is never committed.
//
// Every full over (6 legal balls) is put in a bucket by
//   phase    overs 1 to 6, 7 to 15, 16 to 20
//   wickets  fallen in the innings before the over: 0 to 2, 3 to 5, 6 or more
//   innings  first or second (super overs are ignored)
// and for each bucket we keep the histogram of runs in the over (extras included), how many
// overs had a wicket and how many had a four or six off the bat. A bucket with fewer than 200
// overs falls back to a wider one: phase and wickets, then phase, then every over.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) throw new Error('Usage: node scripts/build-context-odds.mjs <archive folder>');

const MIN_OVERS = 200;
const isWicket = (k) => k !== 'retired hurt' && k !== 'retired not out';
const phaseOf = (over) => (over < 6 ? 0 : over < 15 ? 1 : 2);
const wicketsOf = (w) => (w <= 2 ? 0 : w <= 5 ? 1 : 2);
const fresh = () => ({ overs: 0, runs: [], wicket: 0, boundary: 0 });
const add = (b, runs, wicket, boundary) => {
  b.overs += 1;
  b.runs[runs] = (b.runs[runs] ?? 0) + 1;
  if (wicket) b.wicket += 1;
  if (boundary) b.boundary += 1;
};

const full = {}; // `${phase}-${wickets}-${innings}`
const pw = {}; // `${phase}-${wickets}`
const ph = {}; // `${phase}`
const all = fresh();
const get = (map, key) => (map[key] ??= fresh());
let matches = 0;

for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
  const m = JSON.parse(readFileSync(join(dir, f), 'utf8'));
  matches += 1;
  let inningsIdx = 0;
  for (const inn of m.innings) {
    if (inn.super_over) continue;
    let wickets = 0;
    for (const over of inn.overs) {
      let runs = 0;
      let legal = 0;
      let wicket = false;
      let boundary = false;
      const before = wickets;
      for (const d of over.deliveries) {
        const e = d.extras ?? {};
        if (!e.wides && !e.noballs) legal += 1;
        runs += d.runs.total;
        if (d.runs.batter === 4 || d.runs.batter === 6) boundary = true;
        for (const w of d.wickets ?? []) if (isWicket(w.kind)) { wicket = true; wickets += 1; }
      }
      if (legal < 6 || over.over >= 20) continue;
      const p = phaseOf(over.over);
      const w = wicketsOf(before);
      add(get(full, `${p}-${w}-${inningsIdx}`), runs, wicket, boundary);
      add(get(pw, `${p}-${w}`), runs, wicket, boundary);
      add(get(ph, `${p}`), runs, wicket, boundary);
      add(all, runs, wicket, boundary);
    }
    inningsIdx += 1;
  }
}

const buckets = {};
for (let p = 0; p < 3; p++) {
  for (let w = 0; w < 3; w++) {
    for (let i = 0; i < 2; i++) {
      const candidates = [
        ['phase, wickets and innings', full[`${p}-${w}-${i}`]],
        ['phase and wickets', pw[`${p}-${w}`]],
        ['phase', ph[`${p}`]],
        ['all overs', all],
      ];
      const [level, b] = candidates.find(([, x]) => x && x.overs >= MIN_OVERS) ?? candidates[3];
      const own = full[`${p}-${w}-${i}`]?.overs ?? 0;
      const runs = Array.from({ length: b.runs.length }, (_, r) => b.runs[r] ?? 0);
      buckets[`${p}-${w}-${i}`] = { overs: b.overs, runs, wicket: b.wicket, boundary: b.boundary, level, ownOvers: own };
    }
  }
}

const out = {
  description: 'Context-aware Next Over Call odds. Key = `${phase}-${wickets}-${innings}`: phase 0 = overs 1 to 6, 1 = overs 7 to 15, 2 = overs 16 to 20; wickets 0 = 0 to 2 fallen, 1 = 3 to 5, 2 = 6 or more; innings 0 = first, 1 = second. A bucket with fewer than 200 overs uses the next wider one (see `level`).',
  source: 'Cricsheet IPL archive (https://cricsheet.org), ODC-By 1.0',
  matches,
  minOvers: MIN_OVERS,
  buckets,
};
writeFileSync(new URL('../src/data/ipl-context-odds.json', import.meta.url), `${JSON.stringify(out)}\n`);
for (const [k, b] of Object.entries(buckets)) {
  const mean = b.runs.reduce((a, c, r) => a + c * r, 0) / b.overs;
  console.log(k.padEnd(6), String(b.overs).padStart(6), 'own', String(b.ownOvers).padStart(5), b.level.padEnd(28), 'mean', mean.toFixed(2), 'wkt', (b.wicket / b.overs).toFixed(2), 'bnd', (b.boundary / b.overs).toFixed(2));
}
