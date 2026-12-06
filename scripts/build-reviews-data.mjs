// Offline: derive the DRS Call pricing data from the Cricsheet IPL archive.
//   node scripts/build-reviews-data.mjs <folder with the archive's .json files>
// Writes src/data/ipl-reviews.json. The archive itself is never committed.
//
// Cricsheet marks a review's result as "upheld" (the review succeeded: the on-field call was
// changed) or "struck down" (the review failed: the on-field call stands, including umpire's call).
// DRS Call asks "Decision stands" or "Overturned", so: stands = struck down, overturned = upheld.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) throw new Error('Usage: node scripts/build-reviews-data.mjs <archive folder>');

let matches = 0;
let stands = 0;
let overturned = 0;
for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
  const m = JSON.parse(readFileSync(join(dir, f), 'utf8'));
  matches += 1;
  for (const inn of m.innings) {
    for (const over of inn.overs) {
      for (const d of over.deliveries) {
        if (!d.review) continue;
        if (d.review.decision === 'upheld') overturned += 1;
        else if (d.review.decision === 'struck down') stands += 1;
      }
    }
  }
}
const out = { matches, reviews: stands + overturned, stands, overturned };
writeFileSync(new URL('../src/data/ipl-reviews.json', import.meta.url), `${JSON.stringify(out, null, 2)}\n`);
console.log(out);
