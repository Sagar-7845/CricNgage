// Turn a Cricsheet JSON match (https://cricsheet.org/format/json/) into match info and an
// ordered, ball-by-ball event list. Pure: no timers, no DOM.
//
// Event types (each has a `seq`, its 0-based position in the log):
//   innings-start  { innings, battingTeam, bowlingTeam, target }
//   ball           { innings, over, label, bowler, batter, nonStriker, runs, extras, legal, wickets, review }
//   innings-end    { innings, battingTeam, runs, wickets, legalBalls }
//   match-end      { result }
// Super overs are left out: the companion follows the regulation match only.

/** Dismissal kinds that are not credited to the bowler. */
const NOT_BOWLER_CREDIT = new Set(['run out', 'retired hurt', 'retired out', 'retired not out', 'obstructing the field']);
/** Kinds that do not count as a wicket on the scoreboard. */
const NOT_A_WICKET = new Set(['retired hurt', 'retired not out']);

export const isWicketKind = (kind) => !NOT_A_WICKET.has(kind);
export const creditsBowler = (kind) => !NOT_BOWLER_CREDIT.has(kind);

function describeResult(info) {
  const o = info.outcome ?? {};
  if (o.winner) {
    if (o.by?.runs != null) return `${o.winner} won by ${o.by.runs} run${o.by.runs === 1 ? '' : 's'}`;
    if (o.by?.wickets != null) return `${o.winner} won by ${o.by.wickets} wicket${o.by.wickets === 1 ? '' : 's'}`;
    return `${o.winner} won`;
  }
  if (o.result) return o.result === 'tie' ? 'Match tied' : `No result (${o.result})`;
  return 'Result not recorded';
}

export function parseCricsheet(json) {
  if (!json?.info || !Array.isArray(json.innings)) throw new Error('Not a Cricsheet match file');
  const { info: raw } = json;

  const info = Object.freeze({
    teams: raw.teams,
    event: raw.event?.name ?? 'Match',
    matchNumber: raw.event?.match_number ?? raw.event?.stage ?? null,
    season: String(raw.season ?? ''),
    date: raw.dates?.[0] ?? null,
    venue: raw.venue ?? null,
    city: raw.city ?? null,
    overs: raw.overs ?? 20,
    toss: raw.toss ?? null,
    result: describeResult(raw),
    playerOfMatch: raw.player_of_match ?? [],
    players: raw.players ?? {},
  });

  const events = [];
  const push = (e) => events.push(Object.freeze({ seq: events.length, ...e }));
  const regulation = json.innings.filter((inn) => !inn.super_over);

  regulation.forEach((inn, idx) => {
    const innings = idx + 1;
    const bowlingTeam = info.teams.find((t) => t !== inn.team) ?? null;
    push({
      type: 'innings-start',
      innings,
      battingTeam: inn.team,
      bowlingTeam,
      target: inn.target ? { runs: inn.target.runs, overs: inn.target.overs ?? info.overs } : null,
    });

    let runs = 0;
    let wickets = 0;
    let legalBalls = 0;
    for (const over of inn.overs ?? []) {
      let legalInOver = 0;
      for (const d of over.deliveries) {
        const extras = d.extras ?? {};
        const legal = !extras.wides && !extras.noballs;
        const ws = (d.wickets ?? []).map((w) => ({
          playerOut: w.player_out,
          kind: w.kind,
          bowlerCredit: creditsBowler(w.kind),
          fielders: (w.fielders ?? []).map((f) => f.name).filter(Boolean),
        }));
        push({
          type: 'ball',
          innings,
          over: over.over,
          label: `${over.over}.${legalInOver + 1}`,
          bowler: d.bowler,
          batter: d.batter,
          nonStriker: d.non_striker,
          runs: { batter: d.runs.batter, extras: d.runs.extras, total: d.runs.total },
          extras,
          legal,
          wickets: ws,
          review: d.review ? { by: d.review.by, decision: d.review.decision, umpiresCall: Boolean(d.review.umpires_call) } : null,
        });
        if (legal) {
          legalInOver += 1;
          legalBalls += 1;
        }
        runs += d.runs.total;
        wickets += ws.filter((w) => isWicketKind(w.kind)).length;
      }
    }
    push({ type: 'innings-end', innings, battingTeam: inn.team, runs, wickets, legalBalls });
  });

  push({ type: 'match-end', result: info.result });
  return { info, events: Object.freeze(events) };
}

/**
 * Short display name: drop leading initials, so "JJ Bumrah" becomes "Bumrah" and
 * "AB de Villiers" becomes "de Villiers". Names without initials are kept whole.
 */
export function shortName(name) {
  if (!name) return '';
  const parts = name.split(' ');
  if (parts.length > 1 && /^[A-Z]{1,4}$/.test(parts[0])) return parts.slice(1).join(' ');
  return name;
}
